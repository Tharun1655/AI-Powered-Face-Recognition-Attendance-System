"""
auth.py — Teacher Authentication Module
========================================
Handles teacher registration, login, logout, and session management.
Teacher accounts are stored in a JSON file with hashed passwords.
"""

import os
import json
import functools
from dataclasses import dataclass, asdict

from flask import session, redirect, url_for, request, jsonify
from werkzeug.security import generate_password_hash, check_password_hash

# ─── Configuration ──────────────────────────────────────────────────────────────
TEACHERS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "teachers.json")


# ─── Teacher Data Model ─────────────────────────────────────────────────────────

@dataclass
class Teacher:
    """Represents a registered teacher."""
    name: str
    email: str
    password_hash: str


def _load_teachers_raw() -> list[dict]:
    """Load raw teacher dicts from the JSON file."""
    if not os.path.exists(TEACHERS_FILE):
        return []
    with open(TEACHERS_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def _save_teachers_raw(teachers: list[dict]) -> None:
    """Persist teacher dicts to the JSON file."""
    with open(TEACHERS_FILE, "w", encoding="utf-8") as f:
        json.dump(teachers, f, indent=2, ensure_ascii=False)


# ─── Public API ──────────────────────────────────────────────────────────────────

def register_teacher(name: str, email: str, password: str) -> dict:
    """
    Register a new teacher account.

    Parameters
    ----------
    name : str
        Teacher's full name (e.g., "Dr. John Doe").
    email : str
        Teacher's email address (used as login identifier).
    password : str
        Plain-text password (will be hashed before storage).

    Returns
    -------
    dict
        {"success": bool, "message": str}
    """
    if not name or not name.strip():
        return {"success": False, "message": "Name is required."}
    if not email or not email.strip():
        return {"success": False, "message": "Email is required."}
    if not password or len(password) < 4:
        return {"success": False, "message": "Password must be at least 4 characters."}

    email = email.strip().lower()
    name = name.strip()

    # Check if email already registered
    teachers = _load_teachers_raw()
    for t in teachers:
        if t["email"] == email:
            return {"success": False, "message": "An account with this email already exists."}

    # Create new teacher with hashed password
    teacher = Teacher(
        name=name,
        email=email,
        password_hash=generate_password_hash(password),
    )
    teachers.append(asdict(teacher))
    _save_teachers_raw(teachers)

    return {"success": True, "message": f"Account created for {name}!"}


def authenticate_teacher(email: str, password: str) -> dict:
    """
    Verify teacher credentials.

    Parameters
    ----------
    email : str
        Teacher's email.
    password : str
        Plain-text password to verify.

    Returns
    -------
    dict
        {"success": bool, "message": str, "teacher": dict|None}
        On success, "teacher" contains {"name": ..., "email": ...}.
    """
    if not email or not password:
        return {"success": False, "message": "Email and password are required.", "teacher": None}

    email = email.strip().lower()
    teachers = _load_teachers_raw()

    for t in teachers:
        if t["email"] == email:
            if check_password_hash(t["password_hash"], password):
                return {
                    "success": True,
                    "message": "Login successful.",
                    "teacher": {"name": t["name"], "email": t["email"]},
                }
            else:
                return {"success": False, "message": "Incorrect password.", "teacher": None}

    return {"success": False, "message": "No account found with this email.", "teacher": None}


def login_teacher(email: str, name: str) -> None:
    """Store teacher info in the Flask session."""
    session["teacher_email"] = email
    session["teacher_name"] = name


def logout_teacher() -> None:
    """Clear teacher info from the Flask session."""
    session.pop("teacher_email", None)
    session.pop("teacher_name", None)


def get_current_teacher() -> dict | None:
    """
    Get the currently logged-in teacher from the session.

    Returns
    -------
    dict or None
        {"name": ..., "email": ...} if logged in, else None.
    """
    email = session.get("teacher_email")
    if email:
        return {"name": session.get("teacher_name", "Teacher"), "email": email}
    return None


def login_required(f):
    """
    Flask route decorator that requires teacher authentication.
    Redirects to /login if the user is not logged in.
    For API endpoints (JSON requests), returns 401 instead of redirecting.
    """
    @functools.wraps(f)
    def decorated_function(*args, **kwargs):
        if not get_current_teacher():
            # If it's an AJAX/JSON request, return 401
            if request.is_json or request.headers.get("Accept") == "application/json":
                return jsonify({"success": False, "message": "Authentication required."}), 401
            return redirect(url_for("login_page"))
        return f(*args, **kwargs)
    return decorated_function
