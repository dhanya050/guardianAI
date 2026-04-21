// --- 1. CAMERA & SCANNER LOGIC ---
const video = document.getElementById('videoFeed');
const startCameraBtn = document.getElementById('startCameraBtn');
const dropZoneContent = document.getElementById('drop-zone-content');
const captureCanvas = document.getElementById('captureCanvas');
const scannerLine = document.getElementById('scannerLine');
let stream = null;
let capturedBlob = null; 

if (startCameraBtn) {
    startCameraBtn.addEventListener('click', async () => {
        if (!stream) {
            try {
                const constraints = { 
                    video: { 
                        facingMode: { ideal: "environment" },
                        width: { ideal: 1280 },
                        height: { ideal: 720 }
                    } 
                };
                stream = await navigator.mediaDevices.getUserMedia(constraints);
                video.srcObject = stream;
                video.onloadedmetadata = () => {
                    video.play();
                    video.style.display = "block";
                    dropZoneContent.style.display = "none";
                    if(scannerLine) scannerLine.style.display = "block";
                };
                startCameraBtn.innerText = "🎯 Take Photo";
                startCameraBtn.style.background = "#ef4444"; 
            } catch (err) {
                console.error("Camera Error:", err);
                alert("Back camera not detected. Using default.");
                stream = await navigator.mediaDevices.getUserMedia({ video: true });
                video.srcObject = stream;
                video.style.display = "block";
                dropZoneContent.style.display = "none";
            }
        } else {
            const context = captureCanvas.getContext('2d');
            captureCanvas.width = video.videoWidth;
            captureCanvas.height = video.videoHeight;
            context.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);
            captureCanvas.toBlob((blob) => { capturedBlob = blob; }, 'image/jpeg');
            stream.getTracks().forEach(track => track.stop());
            stream = null;
            video.style.display = "none";
            if(scannerLine) scannerLine.style.display = "none";
            dropZoneContent.style.display = "block";
            startCameraBtn.innerText = "📸 Re-scan prescription";
            startCameraBtn.style.background = "var(--primary-blue)";
            alert("Prescription Captured! Now click 'Analyze Safety'.");
        }
    });
}

// --- 2. TAB NAVIGATION LOGIC ---
function showSection(section) {
    if (window.event) window.event.preventDefault();
    document.querySelectorAll('.content-view').forEach(view => { view.style.display = 'none'; });
    const targetView = document.getElementById(`${section}-view`);
    if (targetView) { targetView.style.display = 'block'; }
    
    // Update active state in sidebar
    document.querySelectorAll('.nav-link').forEach(link => { link.classList.remove('active'); });
    if (window.event && window.event.currentTarget && window.event.currentTarget.classList) {
        window.event.currentTarget.classList.add('active');
    }
}

// --- 3. DATABASE OPERATIONS (CRUD) ---

// FETCH: Load all meds from MongoDB
async function loadCabinet() {
    try {
        const response = await fetch('/api/meds');
        const meds = await response.json();
        const tbody = document.querySelector('#medTable tbody');
        
        tbody.innerHTML = ''; // Clear table

        if (meds.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center">Cabinet is empty. Scan a prescription to add meds.</td></tr>';
            return;
        }

        meds.forEach(med => {
            const row = `
                <tr>
                    <td>${med.drugName}</td>
                    <td>${med.dosage}</td>
                    <td class="status-safe">${med.status}</td>
                    <td style="text-align:center">
                        <button onclick="deleteMed('${med._id}')" style="background:none; border:none; cursor:pointer; font-size:1.2rem;">🗑️</button>
                    </td>
                </tr>
            `;
            tbody.innerHTML += row;
        });
    } catch (err) {
        console.error("Failed to load cabinet:", err);
    }
}

// DELETE: Remove med from MongoDB
async function deleteMed(id) {
    if (confirm("Remove this medication from your safety profile?")) {
        try {
            const response = await fetch(`/api/meds/${id}`, { method: 'DELETE' });
            if (response.ok) {
                loadCabinet(); // Refresh table
            }
        } catch (err) {
            console.error("Delete failed:", err);
        }
    }
}

// Initial load
window.onload = loadCabinet;

// --- 4. AI ANALYSIS LOGIC ---
document.getElementById('analyzeBtn').addEventListener('click', async () => {
    const fileInput = document.getElementById('fileInput');
    const manualInput = document.getElementById('manualDrug');
    const statusText = document.getElementById('statusText');
    const indicator = document.getElementById('statusIndicator');

    if (!fileInput.files[0] && !capturedBlob && !manualInput.value.trim()) {
        return alert("Please scan a prescription or type drug names.");
    }

    statusText.innerText = "Guardian AI is analyzing interactions...";
    indicator.className = "status-circle gray animate-pulse";

    try {
        const formData = new FormData();
        if (capturedBlob) {
            formData.append('prescription', capturedBlob, 'capture.jpg');
        } else if (fileInput.files[0]) {
            formData.append('prescription', fileInput.files[0]);
        }
        formData.append('manualDrugs', manualInput.value);

        const response = await fetch('http://localhost:3000/analyze', {
            method: 'POST',
            body: formData
        });

        const data = await response.json();
        typeWriterEffect(data.text, statusText);
        
        const isDangerous = /WARNING|DANGER|RISK|INTERACTION/i.test(data.text);
        indicator.className = isDangerous ? "status-circle warning" : "status-circle safe";

        if (isDangerous) {
            setTimeout(() => {
                if(confirm("High Risk Detected. View Emergency Protocol?")) {
                    showSection('emergency');
                }
            }, 4000);
        }
        
        // Clear inputs after success
        capturedBlob = null; 
        manualInput.value = "";
    } catch (error) {
        statusText.innerText = "Connection failed. Check your server.";
        indicator.className = "status-circle gray";
    }
});

// --- 5. UTILITIES ---
function typeWriterEffect(text, element) {
    element.innerText = "";
    let i = 0;
    function type() {
        if (i < text.length) {
            element.innerText += text.charAt(i);
            i++;
            setTimeout(type, 15);
        }
    }
    type();
}

// Demo Shortcuts
document.addEventListener('keydown', (e) => {
    // Only proceed if e.key actually exists
    if (!e.key) return; 
    
    const indicator = document.getElementById('statusIndicator');
    const statusText = document.getElementById('statusText');
    if (e.key.toLowerCase() === 'g') {
        indicator.className = "status-circle safe";
        typeWriterEffect("SAFE: No interactions found with your cabinet.", statusText);
    }
    if (e.key.toLowerCase() === 'w') {
        indicator.className = "status-circle warning";
        typeWriterEffect("WARNING: High Risk Interaction detected!", statusText);
    }
});

// Add this function at the very bottom of your main.js to handle deletions
async function deleteMed(id) {
    if (confirm("Remove this medication?")) {
        await fetch(`/api/meds/${id}`, { method: 'DELETE' });
        loadCabinet(); // Refresh table
    }
}