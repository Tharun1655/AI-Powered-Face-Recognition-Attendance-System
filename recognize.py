"""
recognize.py — Real-Time Face Recognition & Attendance Module
==============================================================
Opens the webcam feed, detects faces frame-by-frame, matches them against
stored encodings, draws bounding boxes with names, and manages attendance
records in a CSV file.
"""

import os
import csv
import threading
from datetime import datetime, date

import cv2
import numpy as np
import face_recognition

from register import load_encodings

# ─── Configuration ──────────────────────────────────────────────────────────────
ATTENDANCE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "attendance.csv")
TOLERANCE = 0.5  # Lower = stricter matching (default library value is 0.6)
FRAME_RESIZE_FACTOR = 0.25  # Process at 1/4 resolution for speed


class AttendanceManager:
    """
    Thread-safe attendance tracker for the current class session.

    Tracks which students have been recognized during this session and
    writes records to the CSV file.
    """

    def __init__(self):
        self._lock = threading.Lock()
        self._session_active = False
        self._session_date: str = ""
        self._present_students: set[str] = set()  # Names recognized this session
        self._all_registered: list[str] = []  # Snapshot of registered students
        # ── Session metadata (teacher + class info) ──
        self._teacher: str = ""
        self._subject: str = ""
        self._branch: str = ""
        self._section: str = ""

    @property
    def is_active(self) -> bool:
        return self._session_active

    @property
    def present_students(self) -> list[str]:
        with self._lock:
            return sorted(self._present_students)

    @property
    def session_date(self) -> str:
        return self._session_date

    @property
    def session_info(self) -> dict:
        """Return current session metadata."""
        return {
            "teacher": self._teacher,
            "subject": self._subject,
            "branch": self._branch,
            "section": self._section,
        }

    def start_session(
        self,
        teacher: str = "",
        subject: str = "",
        branch: str = "",
        section: str = "",
    ) -> None:
        """
        Begin a new attendance session for today.

        Parameters
        ----------
        teacher : str
            Name of the teacher conducting the session.
        subject : str
            Subject name (e.g., 'Data Structures').
        branch : str
            Branch/year (e.g., '3rd Year CSE').
        section : str
            Section identifier (e.g., 'G').
        """
        with self._lock:
            from register import get_registered_students
            self._all_registered = get_registered_students()
            self._session_active = True
            self._session_date = date.today().strftime("%Y-%m-%d")
            self._present_students = set()
            self._teacher = teacher
            self._subject = subject
            self._branch = branch
            self._section = section

    def mark_present(self, name: str) -> None:
        """
        Mark a student as present (only once per session).
        Writes a row to the CSV immediately.
        """
        if not self._session_active or name == "Unknown":
            return

        with self._lock:
            if name not in self._present_students:
                self._present_students.add(name)
                self._write_csv_row(name, "Present")

    def end_session(self) -> dict:
        """
        End the current session. Mark any registered students who were
        NOT recognized as Absent in the CSV.

        Returns
        -------
        dict
            Summary with counts of present and absent students.
        """
        with self._lock:
            if not self._session_active:
                return {"message": "No active session to end."}

            absent_students = []
            for student in self._all_registered:
                if student not in self._present_students:
                    self._write_csv_row(student, "Absent")
                    absent_students.append(student)

            summary = {
                "message": "Class session ended.",
                "date": self._session_date,
                "present": len(self._present_students),
                "absent": len(absent_students),
                "present_list": sorted(self._present_students),
                "absent_list": absent_students,
                "subject": self._subject,
                "branch": self._branch,
                "section": self._section,
            }

            self._session_active = False
            self._present_students = set()
            self._all_registered = []
            self._teacher = ""
            self._subject = ""
            self._branch = ""
            self._section = ""

            return summary

    def _write_csv_row(self, name: str, status: str) -> None:
        """Append a single attendance row to the CSV file."""
        file_exists = os.path.exists(ATTENDANCE_FILE)
        with open(ATTENDANCE_FILE, "a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            if not file_exists:
                writer.writerow([
                    "Name", "Date", "Time", "Status",
                    "Teacher", "Subject", "Branch", "Section",
                ])
            writer.writerow([
                name,
                self._session_date,
                datetime.now().strftime("%H:%M:%S"),
                status,
                self._teacher,
                self._subject,
                self._branch,
                self._section,
            ])


# ─── Singleton Attendance Manager ───────────────────────────────────────────────
attendance_manager = AttendanceManager()


class FaceRecognizer:
    """
    Handles real-time face recognition from webcam frames.

    Designed to be used as a generator that yields JPEG-encoded frames
    with bounding boxes drawn around recognized faces.
    """

    def __init__(self):
        self._camera: cv2.VideoCapture | None = None
        self._known_encodings: list[np.ndarray] = []
        self._known_names: list[str] = []
        self._lock = threading.Lock()

    def load_known_faces(self) -> None:
        """Reload face encodings from the pickle file."""
        data = load_encodings()
        with self._lock:
            self._known_encodings = data["encodings"]
            self._known_names = data["names"]

    def start_camera(self) -> bool:
        """
        Open the default webcam. Returns True on success.
        """
        if self._camera is not None and self._camera.isOpened():
            return True

        self._camera = cv2.VideoCapture(0)
        if not self._camera.isOpened():
            self._camera = None
            return False

        # Set reasonable resolution
        self._camera.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        self._camera.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
        return True

    def stop_camera(self) -> None:
        """Release the webcam."""
        if self._camera is not None:
            self._camera.release()
            self._camera = None

    def recognize_frame(self, frame: np.ndarray) -> tuple[np.ndarray, list[str]]:
        """
        Process a single frame: detect faces, match against known encodings,
        and draw annotated bounding boxes.

        Parameters
        ----------
        frame : np.ndarray
            BGR image from the webcam.

        Returns
        -------
        tuple[np.ndarray, list[str]]
            The annotated frame and a list of recognized names.
        """
        # Resize frame for faster processing
        small_frame = cv2.resize(frame, (0, 0), fx=FRAME_RESIZE_FACTOR, fy=FRAME_RESIZE_FACTOR)
        rgb_small = cv2.cvtColor(small_frame, cv2.COLOR_BGR2RGB)

        # Detect and encode faces in the small frame
        face_locations = face_recognition.face_locations(rgb_small, model="hog")
        face_encodings = face_recognition.face_encodings(rgb_small, face_locations)

        recognized_names = []

        with self._lock:
            for encoding, (top, right, bottom, left) in zip(face_encodings, face_locations):
                name = "Unknown"

                if self._known_encodings:
                    # Compare against all known faces
                    distances = face_recognition.face_distance(self._known_encodings, encoding)
                    best_match_idx = np.argmin(distances)

                    if distances[best_match_idx] <= TOLERANCE:
                        name = self._known_names[best_match_idx]

                recognized_names.append(name)

                # Scale bounding box coordinates back to original frame size
                scale = int(1 / FRAME_RESIZE_FACTOR)
                top *= scale
                right *= scale
                bottom *= scale
                left *= scale

                # ── Draw bounding box ────────────────────────────────────────
                if name == "Unknown":
                    box_color = (0, 0, 200)       # Red for unknown
                    text_color = (200, 200, 200)   # Gray text
                else:
                    box_color = (200, 120, 50)     # Indigo-ish (BGR)
                    text_color = (255, 255, 255)   # White text

                # Rectangle around face
                cv2.rectangle(frame, (left, top), (right, bottom), box_color, 2)

                # Filled rectangle behind name label
                cv2.rectangle(frame, (left, bottom - 30), (right, bottom), box_color, cv2.FILLED)
                cv2.putText(
                    frame, name, (left + 6, bottom - 8),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, text_color, 1,
                )

        return frame, recognized_names

    def generate_frames(self):
        """
        Generator that yields JPEG-encoded frames with face annotations.
        Used for Flask's MJPEG streaming response.

        Each frame is yielded as a multipart boundary-delimited JPEG.
        """
        if not self.start_camera():
            return

        self.load_known_faces()
        process_every_n = 2  # Process every 2nd frame for performance
        frame_count = 0
        last_names = []

        while attendance_manager.is_active:
            ret, frame = self._camera.read()
            if not ret:
                break

            frame_count += 1

            # Only run recognition on every Nth frame for performance
            if frame_count % process_every_n == 0:
                frame, last_names = self.recognize_frame(frame)

                # Mark recognized students as present
                for name in last_names:
                    attendance_manager.mark_present(name)
            else:
                # On skipped frames, still draw the last known bounding boxes
                # (simplified: just encode the raw frame)
                pass

            # Encode frame as JPEG
            ret, buffer = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
            if not ret:
                continue

            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n" + buffer.tobytes() + b"\r\n"
            )

        self.stop_camera()


# ─── Module-level recognizer instance ────────────────────────────────────────────
face_recognizer = FaceRecognizer()


def get_attendance_records(filter_date: str | None = None) -> list[dict]:
    """
    Read attendance records from the CSV file.

    Parameters
    ----------
    filter_date : str, optional
        If provided (YYYY-MM-DD), only return records for that date.

    Returns
    -------
    list[dict]
        Each dict has keys: Name, Date, Time, Status.
    """
    if not os.path.exists(ATTENDANCE_FILE):
        return []

    records = []
    with open(ATTENDANCE_FILE, "r", newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if filter_date and row.get("Date") != filter_date:
                continue
            records.append(row)

    return records
