# 🎓 AI-Powered Face Recognition Attendance System

A Python-based attendance management system that uses real-time face recognition to automatically track student attendance.

![Python](https://img.shields.io/badge/Python-3.10+-blue.svg)
![Flask](https://img.shields.io/badge/Flask-3.0+-green.svg)
![OpenCV](https://img.shields.io/badge/OpenCV-4.8+-red.svg)

## ✨ Features

- **Face Registration** — Capture student faces via webcam and store 128-dimensional face encodings
- **Real-Time Recognition** — Live webcam feed with bounding boxes and name labels
- **Automatic Attendance** — Marks students present when recognized; absent when class ends
- **Web Dashboard** — Beautiful dark-themed UI for registration, monitoring, and reporting
- **CSV Export** — Download attendance records as CSV files

## 🏗️ Architecture

```
├── app.py              # Flask web application (routes & API)
├── register.py         # Face registration & encoding module
├── recognize.py        # Real-time face recognition & attendance logic
├── encodings.pkl       # Stored face encodings (auto-generated)
├── attendance.csv      # Attendance records (auto-generated)
├── requirements.txt    # Python dependencies
├── templates/          # HTML templates (Jinja2)
│   ├── base.html
│   ├── register.html
│   ├── start.html
│   └── report.html
└── static/
    ├── css/style.css   # Stylesheet
    └── js/app.js       # Client-side JavaScript
```

## 🚀 Setup & Installation

### Prerequisites

- Python 3.10 or higher
- A webcam connected to your computer
- CMake (required for building dlib)

### 1. Install CMake

**Windows:**
```bash
# Using Chocolatey
choco install cmake

# Or download from https://cmake.org/download/
```

**macOS:**
```bash
brew install cmake
```

**Linux (Ubuntu/Debian):**
```bash
sudo apt-get install cmake build-essential
```

### 2. Create Virtual Environment (Recommended)

```bash
python -m venv venv

# Windows
venv\Scripts\activate

# macOS/Linux
source venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
```

> **Note:** The `face_recognition` library depends on `dlib`, which requires CMake and a C++ compiler. On Windows, install Visual Studio Build Tools with the C++ workload.

### 4. Run the Application

```bash
python app.py
```

Open your browser and navigate to **http://127.0.0.1:5000**

## 📖 Usage Guide

### Step 1: Register Students

1. Go to the **Register** page (`/register`)
2. Enter the student's name
3. Position the student's face in front of the webcam
4. Click **Capture Face** to take a snapshot
5. Click **Register** to encode and save the face

> 💡 Register 2–3 images per student from slightly different angles for better accuracy.

### Step 2: Take Attendance

1. Go to the **Start Attendance** page (`/start`)
2. Click **Start Session** to begin
3. The webcam will activate and begin recognizing faces
4. Recognized students appear with a blue bounding box and their name
5. Unknown faces appear with a red bounding box labeled "Unknown"
6. When done, click **End Class** to finalize attendance
   - Students not detected will be marked as **Absent**

### Step 3: View Reports

1. Go to the **Report** page (`/report`)
2. Select a date to filter records
3. View attendance with Present/Absent status badges
4. Click **Export CSV** to download the data

## ⚙️ Configuration

| Parameter | Location | Default | Description |
|-----------|----------|---------|-------------|
| `TOLERANCE` | `recognize.py` | `0.5` | Face matching threshold (lower = stricter) |
| `FRAME_RESIZE_FACTOR` | `recognize.py` | `0.25` | Resize factor for processing speed |
| `ENCODINGS_FILE` | `register.py` | `encodings.pkl` | Path to face encodings file |
| `ATTENDANCE_FILE` | `recognize.py` | `attendance.csv` | Path to attendance CSV |

## 🔧 Technical Details

- **Face Detection**: Uses HOG (Histogram of Oriented Gradients) model for speed
- **Face Encoding**: Generates 128-dimensional face embeddings using dlib's ResNet model
- **Matching**: Computes Euclidean distance between face encodings; threshold of 0.5
- **Streaming**: MJPEG over HTTP for real-time video in the browser
- **Thread Safety**: Attendance records use threading locks for concurrent access
- **CSV Format**: `Name, Date, Time, Status` with ISO date and 24-hour time

## 📝 License

This project is open-source and available under the MIT License.
