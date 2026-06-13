"""
register.py — Student Face Registration Module
================================================
Handles capturing face images and encoding them using the face_recognition
library. Encodings are serialized and stored in encodings.pkl for later
recognition during attendance sessions.
"""

import os
import pickle
import base64
import numpy as np
import cv2
import face_recognition

# ─── Configuration ──────────────────────────────────────────────────────────────
ENCODINGS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "encodings.pkl")


def load_encodings() -> dict:
    """
    Load existing face encodings from the pickle file.
    Returns a dict with keys 'names' (list[str]) and 'encodings' (list[ndarray]).
    If the file doesn't exist, returns an empty structure.
    """
    if os.path.exists(ENCODINGS_FILE):
        with open(ENCODINGS_FILE, "rb") as f:
            data = pickle.load(f)
        return data
    return {"names": [], "encodings": []}


def save_encodings(data: dict) -> None:
    """
    Persist the encodings dictionary to disk as a pickle file.
    """
    with open(ENCODINGS_FILE, "wb") as f:
        pickle.dump(data, f)


def encode_face_from_image(image: np.ndarray) -> np.ndarray | None:
    """
    Detect and encode the first face found in a BGR image (OpenCV format).

    Parameters
    ----------
    image : np.ndarray
        BGR image from OpenCV or decoded from base64.

    Returns
    -------
    np.ndarray or None
        128-dimensional face encoding, or None if no face was detected.
    """
    # face_recognition expects RGB, OpenCV gives BGR
    rgb_image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)

    # Detect face locations (HOG-based for speed)
    face_locations = face_recognition.face_locations(rgb_image, model="hog")

    if not face_locations:
        return None

    # Encode the first detected face
    encodings = face_recognition.face_encodings(rgb_image, face_locations)
    if not encodings:
        return None

    return encodings[0]


def register_student(name: str, image_data: str) -> dict:
    """
    Register a new student by encoding their face and storing it.

    Parameters
    ----------
    name : str
        Student's display name.
    image_data : str
        Base64-encoded JPEG/PNG image data (may include data URI prefix).

    Returns
    -------
    dict
        {"success": bool, "message": str}
    """
    if not name or not name.strip():
        return {"success": False, "message": "Student name is required."}

    name = name.strip()

    # ── Decode base64 image ──────────────────────────────────────────────────
    try:
        # Strip data URI prefix if present (e.g., "data:image/jpeg;base64,...")
        if "," in image_data:
            image_data = image_data.split(",", 1)[1]

        image_bytes = base64.b64decode(image_data)
        np_arr = np.frombuffer(image_bytes, dtype=np.uint8)
        image = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)

        if image is None:
            return {"success": False, "message": "Could not decode the image."}
    except Exception as e:
        return {"success": False, "message": f"Invalid image data: {e}"}

    # ── Encode the face ──────────────────────────────────────────────────────
    encoding = encode_face_from_image(image)
    if encoding is None:
        return {
            "success": False,
            "message": "No face detected in the image. Please try again with better lighting and face positioning.",
        }

    # ── Store the encoding ───────────────────────────────────────────────────
    data = load_encodings()
    data["names"].append(name)
    data["encodings"].append(encoding)
    save_encodings(data)

    return {
        "success": True,
        "message": f"Student '{name}' registered successfully! ({len(data['names'])} total students enrolled)",
    }


def get_registered_students() -> list[str]:
    """Return a list of all registered student names (may contain duplicates
    if a student registered multiple face samples)."""
    data = load_encodings()
    # Return unique names preserving order
    seen = set()
    unique = []
    for n in data["names"]:
        if n not in seen:
            seen.add(n)
            unique.append(n)
    return unique
