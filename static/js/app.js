/* =============================================================
   FaceTrack — AI-Powered Attendance System
   Main JavaScript (app.js)
   ============================================================= */

'use strict';

/* =============================================================
   1. UTILITY HELPERS
   ============================================================= */

/**
 * Shorthand for document.getElementById.
 * @param {string} id - Element ID.
 * @returns {HTMLElement|null}
 */
const $ = (id) => document.getElementById(id);

/**
 * Shows an inline status message with auto-dismiss.
 * @param {string}  containerId - The ID of the .status-message element.
 * @param {string}  text        - Message text.
 * @param {'success'|'error'} type - Message type.
 * @param {number}  duration    - Auto-dismiss duration in ms (0 = no auto-dismiss).
 */
function showStatus(containerId, text, type = 'success', duration = 5000) {
    const el = $(containerId);
    if (!el) return;
    el.textContent = text;
    el.className = `status-message ${type}`;
    el.style.display = 'block';
    if (duration > 0) {
        setTimeout(() => { el.style.display = 'none'; }, duration);
    }
}

/**
 * Format a Date object to 'YYYY-MM-DD'.
 * @param {Date} d
 * @returns {string}
 */
function formatDate(d) {
    const yyyy = d.getFullYear();
    const mm   = String(d.getMonth() + 1).padStart(2, '0');
    const dd   = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

/**
 * Format a Date object to 'HH:MM:SS' (24h).
 * @param {Date} d
 * @returns {string}
 */
function formatTime(d) {
    return d.toLocaleTimeString('en-GB', { hour12: false });
}

/**
 * Get initials from a name string (e.g. "John Doe" → "JD").
 * @param {string} name
 * @returns {string}
 */
function getInitials(name) {
    return name
        .split(' ')
        .map(w => w.charAt(0).toUpperCase())
        .slice(0, 2)
        .join('');
}


/* =============================================================
   2. MOBILE NAVIGATION TOGGLE
   ============================================================= */
document.addEventListener('DOMContentLoaded', () => {
    const toggle = $('navToggle');
    const links  = $('navLinks');

    if (toggle && links) {
        toggle.addEventListener('click', () => {
            toggle.classList.toggle('active');
            links.classList.toggle('open');
        });

        // Close menu when a link is clicked (mobile)
        links.querySelectorAll('.nav-link').forEach(link => {
            link.addEventListener('click', () => {
                toggle.classList.remove('active');
                links.classList.remove('open');
            });
        });
    }

    // Auto-dismiss flash messages after 6 seconds
    document.querySelectorAll('.flash-message').forEach(flash => {
        setTimeout(() => {
            flash.style.transition = 'opacity 0.3s, transform 0.3s';
            flash.style.opacity = '0';
            flash.style.transform = 'translateY(-10px)';
            setTimeout(() => flash.remove(), 300);
        }, 6000);
    });
});


/* =============================================================
   3. REGISTRATION PAGE — Webcam & Capture
   ============================================================= */
(function initRegisterPage() {
    const video       = $('webcamFeed');
    const canvas      = $('captureCanvas');
    const captureBtn  = $('captureBtn');
    const registerBtn = $('registerBtn');
    const nameInput   = $('studentName');
    const previewImg  = $('previewImage');
    const previewBox  = $('previewBox');
    const overlay     = $('videoOverlay');
    const scanLine    = $('scanLine');
    const statusEl    = $('registerStatus');

    // Exit early if we're not on the register page
    if (!video || !canvas) return;

    let capturedImageData = null;
    let stream = null;

    /**
     * Initialise the webcam.
     */
    async function startWebcam() {
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
                audio: false
            });
            video.srcObject = stream;
            video.addEventListener('loadeddata', () => {
                // Hide the overlay once video is loaded
                if (overlay) overlay.classList.add('hidden');
                // Enable the capture button
                captureBtn.disabled = false;
                // Start the scan line animation
                if (scanLine) scanLine.classList.add('active');
            });
        } catch (err) {
            console.error('Webcam access denied:', err);
            if (overlay) {
                overlay.querySelector('.video-overlay-text').textContent =
                    '⚠️ Camera access denied. Please allow camera permissions.';
            }
        }
    }

    /**
     * Capture the current video frame and convert to base64 JPEG.
     */
    function captureFrame() {
        const ctx = canvas.getContext('2d');
        canvas.width  = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        // Convert canvas to base64 data URL (JPEG, quality 0.92)
        capturedImageData = canvas.toDataURL('image/jpeg', 0.92);

        // Show the preview
        if (previewImg) {
            previewImg.src = capturedImageData;
        }
        if (previewBox) {
            previewBox.classList.add('has-image');
        }

        // Enable the register button if name is filled
        updateRegisterBtnState();

        // Flash a brief feedback
        showStatus('registerStatus', '📸 Face captured successfully!', 'success', 3000);
    }

    /**
     * Enable / disable the Register button based on form state.
     */
    function updateRegisterBtnState() {
        if (registerBtn) {
            registerBtn.disabled = !(capturedImageData && nameInput && nameInput.value.trim());
        }
    }

    /**
     * Send the captured image + name to the server via POST /register.
     */
    async function registerStudent() {
        const name = nameInput.value.trim();
        if (!name || !capturedImageData) {
            showStatus('registerStatus', '❌ Please enter a name and capture a photo.', 'error');
            return;
        }

        // Disable button during submission
        registerBtn.disabled = true;
        registerBtn.innerHTML = '<span class="btn-icon">⏳</span> Registering…';

        try {
            const response = await fetch('/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: name, image: capturedImageData })
            });

            const data = await response.json();

            if (response.ok && data.success) {
                showStatus('registerStatus', `✅ ${data.message || 'Student registered successfully!'}`, 'success', 0);
                // Reset form
                nameInput.value = '';
                capturedImageData = null;
                if (previewBox) previewBox.classList.remove('has-image');
                if (previewImg) previewImg.src = '';
            } else {
                showStatus('registerStatus', `❌ ${data.message || 'Registration failed.'}`, 'error');
            }
        } catch (err) {
            console.error('Registration error:', err);
            showStatus('registerStatus', '❌ Network error. Please try again.', 'error');
        } finally {
            registerBtn.innerHTML = '<span class="btn-icon">✅</span> Register Student';
            updateRegisterBtnState();
        }
    }

    // ── Event Listeners ──
    captureBtn.addEventListener('click', captureFrame);
    registerBtn.addEventListener('click', registerStudent);
    if (nameInput) nameInput.addEventListener('input', updateRegisterBtnState);

    // Start webcam on page load
    startWebcam();
})();


/* =============================================================
   4. LIVE ATTENDANCE PAGE — Clock, Polling, End Class
   ============================================================= */
(function initAttendancePage() {
    const dateEl       = $('currentDate');
    const timeEl       = $('currentTime');
    const countEl      = $('detectedCount');
    const listEl       = $('detectedList');
    const emptyEl      = $('detectedEmpty');
    const endBtn       = $('endClassBtn');
    const startBtn     = $('startSessionBtn');
    const statusDot    = $('statusDot');
    const statusLabel  = $('statusLabel');
    const liveFeed     = $('liveFeed');

    // Exit early if we're not on the attendance page
    if (!dateEl || !timeEl) return;

    let pollingInterval = null;
    let classEnded = false;
    let sessionActive = false;

    /**
     * Update the live clock display every second.
     */
    function updateClock() {
        const now = new Date();
        dateEl.textContent = now.toLocaleDateString('en-US', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
        });
        timeEl.textContent = formatTime(now);
    }

    /**
     * Start a new attendance session.
     */
    async function startSession() {
        if (startBtn) {
            startBtn.disabled = true;
            startBtn.innerHTML = '<span class="btn-icon">⏳</span> Starting…';
        }

        try {
            // Gather class info from form
            const subjectInput = $('subjectName');
            const branchInput = $('branchName');
            const sectionInput = $('sectionName');
            const subject = subjectInput ? subjectInput.value.trim() : '';
            const branch = branchInput ? branchInput.value.trim() : '';
            const section = sectionInput ? sectionInput.value.trim() : '';

            if (!subject || !branch || !section) {
                alert('Please fill in Subject, Branch, and Section before starting.');
                if (startBtn) {
                    startBtn.disabled = false;
                    startBtn.innerHTML = '<span class="btn-icon">▶️</span> Start Session';
                }
                return;
            }

            const response = await fetch('/start_session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subject, branch, section })
            });
            const data = await response.json();

            if (response.ok && data.success) {
                sessionActive = true;
                classEnded = false;

                // Show the video feed
                if (liveFeed) {
                    liveFeed.src = '/video_feed';
                    liveFeed.style.display = '';
                }

                // Update status indicator
                if (statusDot) {
                    statusDot.classList.add('status-active');
                    statusDot.classList.remove('status-ended');
                }
                if (statusLabel) statusLabel.textContent = 'Class In Session';

                // Hide the class info form and show session info in sidebar
                const classInfoForm = $('classInfoForm');
                if (classInfoForm) classInfoForm.style.display = 'none';

                // Populate sidebar session info
                const sessionSubject = $('sessionSubject');
                const sessionBranch = $('sessionBranch');
                const sessionSection = $('sessionSection');
                if (sessionSubject) { sessionSubject.textContent = subject; $('sessionSubjectRow').style.display = ''; }
                if (sessionBranch) { sessionBranch.textContent = branch; $('sessionBranchRow').style.display = ''; }
                if (sessionSection) { sessionSection.textContent = section; $('sessionSectionRow').style.display = ''; }

                // Hide start button, show end button
                if (startBtn) startBtn.style.display = 'none';
                if (endBtn) endBtn.style.display = '';

                // Start polling for detected students
                pollAttendance();
                pollingInterval = setInterval(pollAttendance, 2000);
            } else {
                alert(data.message || 'Failed to start session.');
                if (startBtn) {
                    startBtn.disabled = false;
                    startBtn.innerHTML = '<span class="btn-icon">▶️</span> Start Session';
                }
            }
        } catch (err) {
            console.error('Start session error:', err);
            alert('Network error. Please try again.');
            if (startBtn) {
                startBtn.disabled = false;
                startBtn.innerHTML = '<span class="btn-icon">▶️</span> Start Session';
            }
        }
    }

    /**
     * Fetch the current attendance status from the server and update the UI.
     * Backend returns: { active: bool, present: ["name1", "name2", ...], date: "YYYY-MM-DD" }
     */
    async function pollAttendance() {
        if (classEnded) return;

        try {
            const response = await fetch('/attendance_status');
            const data = await response.json();

            if (!data) return;

            // Backend sends data.present as a flat array of student name strings
            const students = Array.isArray(data.present) ? data.present : [];

            // Update count
            if (countEl) countEl.textContent = students.length;

            // Clear the list (keep empty placeholder logic)
            if (listEl) {
                // Remove all existing items except the empty placeholder
                listEl.querySelectorAll('.detected-item').forEach(el => el.remove());

                if (students.length === 0) {
                    if (emptyEl) emptyEl.style.display = '';
                } else {
                    if (emptyEl) emptyEl.style.display = 'none';

                    students.forEach(name => {
                        const li = document.createElement('li');
                        li.className = 'detected-item fade-in';
                        li.innerHTML = `
                            <div class="detected-avatar">${getInitials(name)}</div>
                            <span class="detected-name">${escapeHtml(name)}</span>
                        `;
                        listEl.appendChild(li);
                    });
                }
            }

            // Check if session was ended externally
            if (!data.active && sessionActive) {
                classEnded = true;
                sessionActive = false;
                if (pollingInterval) clearInterval(pollingInterval);
                if (statusDot) {
                    statusDot.classList.remove('status-active');
                    statusDot.classList.add('status-ended');
                }
                if (statusLabel) statusLabel.textContent = 'Class Ended';
            }
        } catch (err) {
            console.error('Polling error:', err);
        }
    }

    /**
     * End the current class session.
     */
    async function endClass() {
        if (classEnded) return;

        // Confirm action
        if (!confirm('Are you sure you want to end this class session?')) return;

        endBtn.disabled = true;
        endBtn.innerHTML = '<span class="btn-icon">⏳</span> Ending…';

        try {
            const response = await fetch('/end_class', { method: 'POST' });
            const data = await response.json();

            if (response.ok) {
                classEnded = true;
                sessionActive = false;

                // Update status indicator
                if (statusDot) {
                    statusDot.classList.remove('status-active');
                    statusDot.classList.add('status-ended');
                }
                if (statusLabel) statusLabel.textContent = 'Class Ended';

                // Stop polling
                if (pollingInterval) clearInterval(pollingInterval);

                // Stop the video feed
                if (liveFeed) liveFeed.src = '';

                endBtn.innerHTML = '<span class="btn-icon">✅</span> Class Ended';

                // Show a summary alert
                let msg = data.message || 'Class ended.';
                if (data.present !== undefined && data.absent !== undefined) {
                    msg += `\n\nPresent: ${data.present}\nAbsent: ${data.absent}`;
                }
                alert(msg);
            } else {
                alert(data.message || 'Failed to end class.');
                endBtn.disabled = false;
                endBtn.innerHTML = '<span class="btn-icon">🛑</span> End Class';
            }
        } catch (err) {
            console.error('End class error:', err);
            alert('Network error. Please try again.');
            endBtn.disabled = false;
            endBtn.innerHTML = '<span class="btn-icon">🛑</span> End Class';
        }
    }

    // ── Escape HTML to prevent XSS ──
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.appendChild(document.createTextNode(text));
        return div.innerHTML;
    }

    // ── Event Listeners ──
    if (endBtn) endBtn.addEventListener('click', endClass);
    if (startBtn) startBtn.addEventListener('click', startSession);

    // ── Start the clock ──
    updateClock();
    setInterval(updateClock, 1000);

    // If session is already active (page reload), start polling
    // We check via the initial attendance_status call
    (async function checkInitialState() {
        try {
            const response = await fetch('/attendance_status');
            const data = await response.json();
            if (data && data.active) {
                sessionActive = true;
                if (liveFeed) {
                    liveFeed.src = '/video_feed';
                    liveFeed.style.display = '';
                }
                if (startBtn) startBtn.style.display = 'none';
                if (endBtn) endBtn.style.display = '';
                if (statusDot) statusDot.classList.add('status-active');
                if (statusLabel) statusLabel.textContent = 'Class In Session';
                pollAttendance();
                pollingInterval = setInterval(pollAttendance, 2000);
            } else {
                // Show start button, hide end button and feed
                if (startBtn) startBtn.style.display = '';
                if (endBtn) endBtn.style.display = 'none';
                if (liveFeed) liveFeed.style.display = 'none';
                if (statusDot) statusDot.classList.remove('status-active');
                if (statusLabel) statusLabel.textContent = 'No Active Session';
            }
        } catch (err) {
            console.error('Initial state check error:', err);
        }
    })();
})();


/* =============================================================
   5. REPORT PAGE — Date Filter, Data Loading, Stats
   ============================================================= */
(function initReportPage() {
    const dateFilter  = $('dateFilter');
    const reportBody  = $('reportBody');
    const spinner     = $('tableSpinner');
    const emptyState  = $('tableEmpty');
    const tableWrap   = $('tableWrapper');
    const statTotal   = $('statTotal');
    const statPresent = $('statPresent');
    const statAbsent  = $('statAbsent');
    const exportBtn   = $('exportBtn');

    // Exit early if we're not on the report page
    if (!dateFilter || !reportBody) return;

    // Default date to today
    dateFilter.value = formatDate(new Date());

    const subjectFilter = $('subjectFilter');
    const branchFilter = $('branchFilter');

    /**
     * Fetch attendance records for the selected date and render the table.
     */
    async function loadReport() {
        const date = dateFilter.value;
        if (!date) return;

        // Show loading state
        if (spinner)    spinner.style.display    = '';
        if (emptyState) emptyState.style.display = 'none';
        if (tableWrap)  tableWrap.style.display  = 'none';
        reportBody.innerHTML = '';

        try {
            const response = await fetch(`/report_data?date=${encodeURIComponent(date)}`);
            const data = await response.json();

            const records = Array.isArray(data.records) ? data.records : (Array.isArray(data) ? data : []);

            // Hide spinner
            if (spinner) spinner.style.display = 'none';

            // Apply subject/branch filters
            let filteredRecords = records;
            const selectedSubject = subjectFilter ? subjectFilter.value : '';
            const selectedBranch = branchFilter ? branchFilter.value : '';

            if (selectedSubject) {
                filteredRecords = filteredRecords.filter(r => (r.Subject || r.subject) === selectedSubject);
            }
            if (selectedBranch) {
                filteredRecords = filteredRecords.filter(r => (r.Branch || r.branch) === selectedBranch);
            }

            // Populate filter dropdowns with unique values from unfiltered records
            if (subjectFilter) {
                const subjects = [...new Set(records.map(r => r.Subject || r.subject).filter(Boolean))];
                const currentVal = subjectFilter.value;
                subjectFilter.innerHTML = '<option value="">All Subjects</option>' + subjects.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
                subjectFilter.value = currentVal;
            }
            if (branchFilter) {
                const branches = [...new Set(records.map(r => r.Branch || r.branch).filter(Boolean))];
                const currentVal = branchFilter.value;
                branchFilter.innerHTML = '<option value="">All Branches</option>' + branches.map(b => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('');
                branchFilter.value = currentVal;
            }

            if (filteredRecords.length === 0) {
                // Show empty state
                if (emptyState) emptyState.style.display = '';
                if (tableWrap)  tableWrap.style.display  = 'none';
                updateStats(0, 0, 0);
                return;
            }

            // Show table
            if (tableWrap) tableWrap.style.display = '';

            let presentCount = 0;
            let absentCount  = 0;

            filteredRecords.forEach((record, index) => {
                // Backend returns CSV column names: Name, Date, Time, Status (capitalized)
                const status    = (record.Status || record.status || 'Present').toLowerCase();
                const isPresent = status === 'present';

                if (isPresent) presentCount++;
                else absentCount++;

                const tr = document.createElement('tr');
                tr.className = 'fade-in';
                tr.innerHTML = `
                    <td>${index + 1}</td>
                    <td>${escapeHtml(record.Name || record.name || '—')}</td>
                    <td>${escapeHtml(record.Date || record.date || date)}</td>
                    <td>${escapeHtml(record.Time || record.time || '—')}</td>
                    <td>${escapeHtml(record.Subject || record.subject || '—')}</td>
                    <td>${escapeHtml(record.Branch || record.branch || '—')}</td>
                    <td>${escapeHtml(record.Section || record.section || '—')}</td>
                    <td>
                        <span class="badge ${isPresent ? 'badge-present' : 'badge-absent'}">
                            ${isPresent ? '✅ Present' : '❌ Absent'}
                        </span>
                    </td>
                `;
                reportBody.appendChild(tr);
            });

            updateStats(filteredRecords.length, presentCount, absentCount);

        } catch (err) {
            console.error('Report loading error:', err);
            if (spinner) spinner.style.display = 'none';
            if (emptyState) {
                emptyState.querySelector('p').textContent = '⚠️ Failed to load records. Please try again.';
                emptyState.style.display = '';
            }
        }
    }

    /**
     * Update the summary stat cards.
     */
    function updateStats(total, present, absent) {
        if (statTotal)   statTotal.textContent   = total;
        if (statPresent) statPresent.textContent = present;
        if (statAbsent)  statAbsent.textContent  = absent;
    }

    /**
     * Escape HTML to prevent XSS.
     */
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.appendChild(document.createTextNode(text));
        return div.innerHTML;
    }

    /**
     * Update the export CSV link with the current date filter.
     */
    function updateExportLink() {
        if (exportBtn) {
            const date = dateFilter.value;
            exportBtn.href = `/export_csv${date ? '?date=' + encodeURIComponent(date) : ''}`;
        }
    }

    // ── Event Listeners ──
    dateFilter.addEventListener('change', () => {
        loadReport();
        updateExportLink();
    });
    if (subjectFilter) subjectFilter.addEventListener('change', loadReport);
    if (branchFilter) branchFilter.addEventListener('change', loadReport);

    // ── Initial load ──
    loadReport();
    updateExportLink();
})();


/* =============================================================
   6. SMOOTH PAGE TRANSITIONS (optional enhancement)
   ============================================================= */
document.addEventListener('DOMContentLoaded', () => {
    // Add fade-in animation to the main content on every page load
    const mainContent = document.querySelector('.main-content');
    if (mainContent) {
        mainContent.style.opacity = '0';
        mainContent.style.transform = 'translateY(15px)';
        requestAnimationFrame(() => {
            mainContent.style.transition = 'opacity 0.5s cubic-bezier(0.16,1,0.3,1), transform 0.5s cubic-bezier(0.16,1,0.3,1)';
            mainContent.style.opacity = '1';
            mainContent.style.transform = 'translateY(0)';
        });
    }

    // Intercept navigation links for a smooth exit animation
    document.querySelectorAll('a.nav-link').forEach(link => {
        link.addEventListener('click', function(e) {
            // Skip if it's the current page or has active class
            if (this.classList.contains('active')) return;

            const href = this.getAttribute('href');
            if (!href || href.startsWith('#') || href.startsWith('javascript')) return;

            e.preventDefault();
            const main = document.querySelector('.main-content');
            if (main) {
                main.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
                main.style.opacity = '0';
                main.style.transform = 'translateY(-10px)';
                setTimeout(() => { window.location.href = href; }, 200);
            } else {
                window.location.href = href;
            }
        });
    });
});


/* =============================================================
   7. AUTH PAGES — Login & Signup
   ============================================================= */
(function initAuthPages() {
    // ── LOGIN PAGE ──
    const loginBtn = $('loginBtn');
    const loginEmail = $('loginEmail');
    const loginPassword = $('loginPassword');

    if (loginBtn && loginEmail && loginPassword) {
        loginBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            const email = loginEmail.value.trim();
            const password = loginPassword.value;

            if (!email || !password) {
                showStatus('authStatus', 'Please fill in all fields.', 'error');
                return;
            }

            loginBtn.disabled = true;
            loginBtn.textContent = 'Signing in...';

            try {
                const response = await fetch('/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, password })
                });
                const data = await response.json();

                if (data.success) {
                    window.location.href = '/register';
                } else {
                    showStatus('authStatus', data.message || 'Login failed.', 'error');
                    loginBtn.disabled = false;
                    loginBtn.textContent = 'Sign In';
                }
            } catch (err) {
                showStatus('authStatus', 'Network error. Please try again.', 'error');
                loginBtn.disabled = false;
                loginBtn.textContent = 'Sign In';
            }
        });

        // Allow Enter key to submit
        [loginEmail, loginPassword].forEach(input => {
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') loginBtn.click();
            });
        });
    }

    // ── SIGNUP PAGE ──
    const signupBtn = $('signupBtn');
    const signupName = $('signupName');
    const signupEmail = $('signupEmail');
    const signupPassword = $('signupPassword');
    const signupConfirm = $('signupConfirm');

    if (signupBtn && signupName && signupEmail) {
        signupBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            const name = signupName.value.trim();
            const email = signupEmail.value.trim();
            const password = signupPassword.value;
            const confirm = signupConfirm.value;

            if (!name || !email || !password || !confirm) {
                showStatus('authStatus', 'Please fill in all fields.', 'error');
                return;
            }

            if (password !== confirm) {
                showStatus('authStatus', 'Passwords do not match.', 'error');
                return;
            }

            if (password.length < 4) {
                showStatus('authStatus', 'Password must be at least 4 characters.', 'error');
                return;
            }

            signupBtn.disabled = true;
            signupBtn.textContent = 'Creating account...';

            try {
                const response = await fetch('/signup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, email, password })
                });
                const data = await response.json();

                if (data.success) {
                    showStatus('authStatus', 'Account created! Redirecting to login...', 'success', 0);
                    setTimeout(() => { window.location.href = '/login'; }, 1500);
                } else {
                    showStatus('authStatus', data.message || 'Signup failed.', 'error');
                    signupBtn.disabled = false;
                    signupBtn.textContent = 'Create Account';
                }
            } catch (err) {
                showStatus('authStatus', 'Network error. Please try again.', 'error');
                signupBtn.disabled = false;
                signupBtn.textContent = 'Create Account';
            }
        });

        // Allow Enter key on last field to submit
        if (signupConfirm) {
            signupConfirm.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') signupBtn.click();
            });
        }
    }
})();
