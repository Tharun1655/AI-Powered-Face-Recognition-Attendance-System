"""
app.py -- Flask Web Application for Face Recognition Attendance System
=====================================================================
Provides web routes for teacher authentication, student registration,
live attendance monitoring with MJPEG streaming, and attendance report
viewing/export.
"""

import os
from datetime import date

from flask import (
    Flask,
    Response,
    jsonify,
    render_template,
    request,
    redirect,
    url_for,
    flash,
    send_file,
    session,
)

from auth import (
    register_teacher,
    authenticate_teacher,
    login_teacher,
    logout_teacher,
    get_current_teacher,
    login_required,
)
from register import register_student, get_registered_students
from recognize import (
    face_recognizer,
    attendance_manager,
    get_attendance_records,
    ATTENDANCE_FILE,
)

# --- Flask App Setup ---------------------------------------------------------
app = Flask(__name__)
# Stable secret key so sessions persist across debug reloads
app.secret_key = "facetrack-secret-key-change-in-production-2026"


# --- Routes ------------------------------------------------------------------

@app.route("/")
def index():
    """Redirect root to login or register depending on auth state."""
    if get_current_teacher():
        return redirect(url_for("register_page"))
    return redirect(url_for("login_page"))


# -- Authentication -----------------------------------------------------------

@app.route("/login", methods=["GET"])
def login_page():
    """Render the teacher login page."""
    # If already logged in, redirect to main app
    if get_current_teacher():
        return redirect(url_for("register_page"))
    return render_template("login.html")


@app.route("/login", methods=["POST"])
def login_api():
    """
    API endpoint for teacher login.
    Expects JSON body: {"email": "...", "password": "..."}
    """
    data = request.get_json()
    if not data:
        return jsonify({"success": False, "message": "No data received."}), 400

    email = data.get("email", "")
    password = data.get("password", "")

    result = authenticate_teacher(email, password)
    if result["success"]:
        teacher = result["teacher"]
        login_teacher(teacher["email"], teacher["name"])
        return jsonify({"success": True, "message": "Login successful."})
    else:
        return jsonify({"success": False, "message": result["message"]}), 401


@app.route("/signup", methods=["GET"])
def signup_page():
    """Render the teacher signup page."""
    if get_current_teacher():
        return redirect(url_for("register_page"))
    return render_template("signup.html")


@app.route("/signup", methods=["POST"])
def signup_api():
    """
    API endpoint for teacher registration.
    Expects JSON body: {"name": "...", "email": "...", "password": "..."}
    """
    data = request.get_json()
    if not data:
        return jsonify({"success": False, "message": "No data received."}), 400

    name = data.get("name", "")
    email = data.get("email", "")
    password = data.get("password", "")

    result = register_teacher(name, email, password)
    status_code = 200 if result["success"] else 400
    return jsonify(result), status_code


@app.route("/logout")
def logout():
    """Log the teacher out and redirect to login page."""
    logout_teacher()
    return redirect(url_for("login_page"))


# -- Student Registration (protected) ----------------------------------------

@app.route("/register", methods=["GET"])
@login_required
def register_page():
    """Render the student registration page with webcam capture UI."""
    students = get_registered_students()
    return render_template("register.html", students=students)


@app.route("/register", methods=["POST"])
@login_required
def register_api():
    """
    API endpoint to register a new student.
    Expects JSON body: {"name": "...", "image": "base64-encoded-image"}
    """
    data = request.get_json()
    if not data:
        return jsonify({"success": False, "message": "No data received."}), 400

    name = data.get("name", "")
    image_data = data.get("image", "")

    result = register_student(name, image_data)
    status_code = 200 if result["success"] else 400
    return jsonify(result), status_code


# -- Live Attendance (protected) ----------------------------------------------

@app.route("/start", methods=["GET"])
@login_required
def start_page():
    """Render the live attendance monitoring page."""
    return render_template("start.html", session_active=attendance_manager.is_active)


@app.route("/start_session", methods=["POST"])
@login_required
def start_session():
    """
    Begin a new attendance session with class metadata.
    Expects JSON body: {"subject": "...", "branch": "...", "section": "..."}
    """
    if attendance_manager.is_active:
        return jsonify({"success": False, "message": "Session already active."})

    registered = get_registered_students()
    if not registered:
        return jsonify({
            "success": False,
            "message": "No students registered. Please register students first.",
        })

    # Extract class metadata from request
    data = request.get_json() or {}
    subject = data.get("subject", "").strip()
    branch = data.get("branch", "").strip()
    section = data.get("section", "").strip()

    if not subject or not branch or not section:
        return jsonify({
            "success": False,
            "message": "Subject, Branch, and Section are required.",
        }), 400

    # Get current teacher name
    teacher = get_current_teacher()
    teacher_name = teacher["name"] if teacher else "Unknown"

    attendance_manager.start_session(
        teacher=teacher_name,
        subject=subject,
        branch=branch,
        section=section,
    )
    return jsonify({"success": True, "message": "Attendance session started."})


@app.route("/video_feed")
def video_feed():
    """
    MJPEG streaming endpoint. Returns a multipart response where each
    part is a JPEG-encoded frame from the webcam with face annotations.
    """
    return Response(
        face_recognizer.generate_frames(),
        mimetype="multipart/x-mixed-replace; boundary=frame",
    )


@app.route("/attendance_status")
def attendance_status():
    """
    AJAX polling endpoint that returns the current session state:
    - whether a session is active
    - list of students marked present so far
    - session date and class info
    """
    info = attendance_manager.session_info
    return jsonify({
        "active": attendance_manager.is_active,
        "present": attendance_manager.present_students,
        "date": attendance_manager.session_date,
        "subject": info.get("subject", ""),
        "branch": info.get("branch", ""),
        "section": info.get("section", ""),
    })


@app.route("/end_class", methods=["POST"])
@login_required
def end_class():
    """
    End the current attendance session. Students not detected are
    marked as Absent in the CSV.
    """
    summary = attendance_manager.end_session()
    face_recognizer.stop_camera()
    return jsonify(summary)


# -- Reports (protected) -----------------------------------------------------

@app.route("/report")
@login_required
def report_page():
    """Render the attendance report page."""
    return render_template("report.html", today=date.today().strftime("%Y-%m-%d"))


@app.route("/report_data")
@login_required
def report_data():
    """
    API endpoint returning attendance records as JSON.
    Accepts optional query params: date, subject, branch, section.
    """
    filter_date = request.args.get("date", date.today().strftime("%Y-%m-%d"))
    records = get_attendance_records(filter_date)

    # Compute summary statistics
    present = sum(1 for r in records if r.get("Status") == "Present")
    absent = sum(1 for r in records if r.get("Status") == "Absent")

    return jsonify({
        "records": records,
        "summary": {
            "total": len(records),
            "present": present,
            "absent": absent,
        },
    })


@app.route("/export_csv")
@login_required
def export_csv():
    """Download the raw attendance CSV file."""
    if not os.path.exists(ATTENDANCE_FILE):
        flash("No attendance data available yet.", "warning")
        return redirect(url_for("report_page"))

    return send_file(
        ATTENDANCE_FILE,
        mimetype="text/csv",
        as_attachment=True,
        download_name=f"attendance_{date.today().strftime('%Y-%m-%d')}.csv",
    )


# --- Entry Point -------------------------------------------------------------

if __name__ == "__main__":
    # Ensure template and static directories exist
    os.makedirs("templates", exist_ok=True)
    os.makedirs("static/css", exist_ok=True)
    os.makedirs("static/js", exist_ok=True)

    print("\n[*] FaceTrack Attendance System")
    print("=" * 40)
    print(f"[i] Registered students: {len(get_registered_students())}")
    print(f"[>] Open http://127.0.0.1:5000 in your browser")
    print("=" * 40 + "\n")

    app.run(debug=True, host="0.0.0.0", port=5000, threaded=True)
