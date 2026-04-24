// AI & Camera Initialization
let model;
let isModelLoaded = false;
const video = document.getElementById('webcam');
const canvas = document.getElementById('detectionCanvas');
const ctx = canvas.getContext('2d');
const logContainer = document.getElementById('alertLog');
const overlayAlert = document.getElementById('videoOverlayAlert');
const peopleCountBadge = document.getElementById('peopleCountBadge');
const statusBadge = document.getElementById('statusBadge');
const systemLoader = document.getElementById('systemLoader');

// Dashboard Stat Elements
const statUptime = document.getElementById('statUptime');
const statFrames = document.getElementById('statFrames');
const statThreats = document.getElementById('statThreats');
let totalScansAnalysis = 0;
let totalThreatsDetected = 0;
let sessionStartTime = Date.now();

// Settings Elements
const audioToggle = document.getElementById('audioToggle');
const confRange = document.getElementById('confidenceRange');
const confValue = document.getElementById('confValue');
const toggleWeapons = document.getElementById('toggleWeapons');
const toggleCombat = document.getElementById('toggleCombat');
const toggleRunning = document.getElementById('toggleRunning');
const toggleFalling = document.getElementById('toggleFalling');
const toggleLoiter = document.getElementById('toggleLoiter');
const selectDirBtn = document.getElementById('selectDirBtn');
const saveDirName = document.getElementById('saveDirName');
const dirNameSpan = document.getElementById('dirNameSpan');

// New Data Source and Interval Config
const dataSourceSelect = document.getElementById('dataSourceSelect');
const videoFileInput = document.getElementById('videoFileInput');
const fileUploadContainer = document.getElementById('fileUploadContainer');
const scanIntervalSelect = document.getElementById('scanIntervalSelect');
let currentStream = null;

const navDashboardBtn = document.getElementById('navDashboardBtn');
const navLogsBtn = document.getElementById('navLogsBtn');
const navStorageBtn = document.getElementById('navStorageBtn');
const navSettingsBtn = document.getElementById('navSettingsBtn');

const dashboardView = document.getElementById('dashboardView');
const logsView = document.getElementById('logsView');
const storageView = document.getElementById('storageView');
const settingsView = document.getElementById('settingsView');

const launchAppBtn = document.getElementById('launchAppBtn');
const landingView = document.getElementById('landingView');
const mainAppLayout = document.getElementById('mainAppLayout');

// Theme Management
const themeBtns = document.querySelectorAll('.theme-btn');
let THEME_COLORS = { primary: '#00d2ff', danger: '#ff0055', warning: '#ffcc00', success: '#00ff88', surface: '#121620' };

function updateThemeColors() {
    const style = getComputedStyle(document.body);
    THEME_COLORS.primary = style.getPropertyValue('--primary').trim();
    THEME_COLORS.danger = style.getPropertyValue('--danger').trim();
    THEME_COLORS.warning = style.getPropertyValue('--warning').trim();
    THEME_COLORS.success = style.getPropertyValue('--success').trim();
    THEME_COLORS.surface = style.getPropertyValue('--surface').trim();
}

function setTheme(theme) {
    document.body.setAttribute('data-theme', theme);
    localStorage.setItem('vigilant_theme', theme);
    
    // Update Active Button
    themeBtns.forEach(btn => {
        if (btn.getAttribute('data-set-theme') === theme) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    setTimeout(updateThemeColors, 50);
}

// Load Theme on start
const savedTheme = localStorage.getItem('vigilant_theme') || 'cyberpunk';
setTheme(savedTheme);

themeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        setTheme(btn.getAttribute('data-set-theme'));
    });
});

// View Navigation Logic
function switchView(activeBtn, activeView) {
    [navDashboardBtn, navLogsBtn, navStorageBtn, navSettingsBtn].forEach(btn => btn.classList.remove('active'));
    [dashboardView, logsView, storageView, settingsView].forEach(view => view.classList.add('d-none'));
    
    activeBtn.classList.add('active');
    activeView.classList.remove('d-none');
}

navDashboardBtn.addEventListener('click', () => switchView(navDashboardBtn, dashboardView));
navLogsBtn.addEventListener('click', () => switchView(navLogsBtn, logsView));
navStorageBtn.addEventListener('click', () => {
    switchView(navStorageBtn, storageView);
    loadGallery(); // Auto-load gallery when switching to tab
});
navSettingsBtn.addEventListener('click', () => switchView(navSettingsBtn, settingsView));


let MIN_CONFIDENCE = parseFloat(confRange.value);
let loopsStarted = false;

// Audio Context setup
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

// Memory for simple tracking
let trackHistory = {};
let nextTrackId = 0;
let lastAlertTime = {};

// Decoupled FPS Variables
let currentDrawState = { colorBoxes: [], peopleCount: 0 };
let smoothedBoxes = {}; 

// File System Saving configuration
let saveDirectoryHandle = null;

selectDirBtn.addEventListener('click', async () => {
    try {
        if (!window.showDirectoryPicker) {
            pushAlert('Your browser does not support local folder saving.', 'danger');
            return;
        }
        saveDirectoryHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        dirNameSpan.innerText = saveDirectoryHandle.name;
        saveDirName.classList.remove('d-none');
        selectDirBtn.classList.replace('btn-outline-info', 'btn-success');
        selectDirBtn.innerHTML = `<i class="fa-solid fa-folder-closed me-2"></i> ARCHIVE SET`;
        pushAlert(`Successfully linked local archive folder: ${saveDirectoryHandle.name}`, 'success');
        loadGallery(); // Load instantly after link
    } catch (err) { }
});

async function saveImageToDisk(dataUrl) {
    if (!saveDirectoryHandle) return; 
    try {
        const fetchRes = await fetch(dataUrl);
        const blob = await fetchRes.blob();
        const timestampParams = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `VIGILANT_THREAT_${timestampParams}.jpg`;
        
        const fileHandle = await saveDirectoryHandle.getFileHandle(filename, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
    } catch (e) {
        pushAlert('Failed to write screenshot to disk! Check permissions.', 'danger');
    }
}

// Gallery System
document.getElementById('refreshGalleryBtn').addEventListener('click', loadGallery);

async function loadGallery() {
    const emptyState = document.getElementById('galleryEmptyState');
    const galleryGrid = document.getElementById('galleryGrid');
    
    if (!saveDirectoryHandle) {
        emptyState.classList.remove('d-none');
        galleryGrid.classList.add('d-none');
        return;
    }

    try {
        galleryGrid.innerHTML = '';
        let hasImages = false;

        for await (const entry of saveDirectoryHandle.values()) {
            if (entry.kind === 'file' && entry.name.endsWith('.jpg')) {
                hasImages = true;
                const file = await entry.getFile();
                const objUrl = URL.createObjectURL(file);
                
                const item = document.createElement('div');
                item.className = 'gallery-item position-relative rounded shadow-sm overflow-hidden bg-surface cursor-pointer';
                const formattedTime = entry.name.replace('VIGILANT_THREAT_', '').replace('.jpg', '');
                
                item.innerHTML = `
                    <img src="${objUrl}" class="gallery-img object-fit-cover w-100" style="height: 200px;" alt="${entry.name}" loading="lazy">
                    <div class="gallery-info p-3 d-flex justify-content-between align-items-center border-top border-accent-subtle bg-surface">
                        <span class="text-truncate fw-bold fs-6">${formattedTime}</span>
                        <i class="fa-solid fa-magnifying-glass-plus text-primary fs-5 ms-2"></i>
                    </div>
                `;
                
                item.addEventListener('click', () => {
                    document.getElementById('modalEvidenceImg').src = objUrl;
                    document.getElementById('modalTimestamp').innerText = formattedTime;
                    document.getElementById('modalDownloadBtn').href = objUrl;
                    const evidenceModal = new bootstrap.Modal(document.getElementById('evidenceModal'));
                    evidenceModal.show();
                });
                
                galleryGrid.appendChild(item);
            }
        }

        if (hasImages) {
            emptyState.classList.add('d-none');
            galleryGrid.classList.remove('d-none');
        } else {
            emptyState.classList.remove('d-none');
            emptyState.innerHTML = `
                <i class="fa-solid fa-shield-cat text-muted mb-3" style="font-size: 3rem;"></i>
                <h5 class="fw-bold text-muted">Folder is Secure</h5>
                <p class="text-muted small">No threat evidence has been generated in this directory yet.</p>
            `;
            galleryGrid.classList.add('d-none');
        }

    } catch (e) {
        console.warn("Could not load gallery items", e);
    }
}

confRange.addEventListener('input', (e) => {
    MIN_CONFIDENCE = parseFloat(e.target.value);
    confValue.innerText = MIN_CONFIDENCE;
});

document.getElementById('clearLogBtn').addEventListener('click', () => {
    logContainer.innerHTML = '';
});

// Sound Generator
function playBeep(type) {
    if (!audioToggle.checked) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    if (type === 'danger') {
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(600, audioCtx.currentTime);
        oscillator.frequency.linearRampToValueAtTime(1200, audioCtx.currentTime + 0.2);
        gainNode.gain.setValueAtTime(1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);
        oscillator.start(audioCtx.currentTime);
        oscillator.stop(audioCtx.currentTime + 0.4);
    } else {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(440, audioCtx.currentTime);
        gainNode.gain.setValueAtTime(1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
        oscillator.start(audioCtx.currentTime);
        oscillator.stop(audioCtx.currentTime + 0.3);
    }
}

function pushAlert(message, type = 'warning', captureSnapshot = false) {
    const nowOffset = Date.now();
    
    if (lastAlertTime[message] && (nowOffset - lastAlertTime[message]) < 3000) return;
    lastAlertTime[message] = nowOffset;

    const initMsg = logContainer.querySelector('.text-muted.text-center');
    if (initMsg) initMsg.remove();

    let snapshotImgUrl = '';
    
    if (captureSnapshot) {
        snapshotImgUrl = canvas.toDataURL('image/jpeg', 0.6);
        if (saveDirectoryHandle) {
            saveImageToDisk(snapshotImgUrl);
        }
    }

    const timestamp = new Date().toLocaleTimeString();
    const item = document.createElement('div');
    item.className = `log-item ${type} shadow-sm`;
    item.innerHTML = `
        <div class="log-time"><i class="fa-regular fa-clock me-1"></i> ${timestamp}</div>
        <div class="log-msg">${message}</div>
        ${snapshotImgUrl ? `<img src="${snapshotImgUrl}" class="img-fluid mt-2 rounded border border-${type}" style="max-height: 150px; object-fit: cover; border-width: 2px !important;">` : ''}
    `;
    
    logContainer.prepend(item);
    if (logContainer.children.length > 50) logContainer.removeChild(logContainer.lastChild);

    playBeep(type);

    if (type === 'danger') {
        overlayAlert.classList.remove('d-none');
        setTimeout(() => overlayAlert.classList.add('d-none'), 800);
    }
}

function updateTracking(predictions, currentTime) {
    let currentTracks = [];
    // Increase retention time from 1000ms to 5000ms to allow for long scanning intervals
    const RETENTION_MS = 5000; 

    predictions.forEach(pred => {
        let boxIdStr = pred.class; 
        
        if (pred.class === 'person') {
            const [x, y, w, h] = pred.bbox;
            const cx = x + w / 2;
            const cy = y + h / 2;
            
            let bestMatchId = -1;
            let bestMatchDist = Infinity;
            
            for (const [id, history] of Object.entries(trackHistory)) {
                if (history.length === 0) continue;
                const lastNode = history[history.length - 1];
                if (currentTime - lastNode.time > RETENTION_MS) continue;
                const dist = Math.hypot(cx - lastNode.x, cy - lastNode.y);
                if (dist < 120 && dist < bestMatchDist) { // Strict 120px to prevent crowd ID merging
                    bestMatchDist = dist;
                    bestMatchId = id;
                }
            }
            
            if (bestMatchId === -1) {
                bestMatchId = nextTrackId++;
                trackHistory[bestMatchId] = [];
            }
            
            trackHistory[bestMatchId].push({x: cx, y: cy, w: w, h: h, time: currentTime});
            if (trackHistory[bestMatchId].length > 40) trackHistory[bestMatchId].shift(); 
            
            boxIdStr = `person_${bestMatchId}`;
            currentTracks.push({id: bestMatchId, pred: pred});
        }
        
        pred.trackIdStr = boxIdStr; 
    });
    
    for (const id in trackHistory) {
        if (trackHistory[id].length > 0) {
            if (currentTime - trackHistory[id][trackHistory[id].length - 1].time > RETENTION_MS) {
                delete trackHistory[id];
            }
        }
    }
    return currentTracks;
}

function getSpeed(history) {
    if (!history || history.length < 5) return 0;
    const oldNode = history[history.length - 5];
    const currentNode = history[history.length - 1];
    const dist = Math.hypot(currentNode.x - oldNode.x, currentNode.y - oldNode.y);
    const timeDiff = currentNode.time - oldNode.time;
    return timeDiff > 0 ? dist / timeDiff : 0;
}

async function detectionLoop() {
    if (!isModelLoaded || video.paused) {
        return setTimeout(detectionLoop, parseInt(scanIntervalSelect.value) || 100);
    }

    totalScansAnalysis++;

    try {
        const predictions = await model.detect(video);
        const validPredictions = predictions.filter(p => p.score >= MIN_CONFIDENCE);
        
        const timeNow = Date.now();
        let peopleCount = 0;
        let drawingData = [];
        
        const trackedPersons = updateTracking(validPredictions, timeNow);
        
        let fightingIds = new Set();
        if (toggleCombat.checked) {
            for (let i = 0; i < trackedPersons.length; i++) {
                for (let j = i + 1; j < trackedPersons.length; j++) {
                    const p1 = trackedPersons[i];
                    const p2 = trackedPersons[j];
                    const b1 = p1.pred.bbox;
                    const b2 = p2.pred.bbox;
                    
                    const overX = Math.max(0, Math.min(b1[0] + b1[2], b2[0] + b2[2]) - Math.max(b1[0], b2[0]));
                    const overY = Math.max(0, Math.min(b1[1] + b1[3], b2[1] + b2[3]) - Math.max(b1[1], b2[1]));
                    const intersection = overX * overY;
                    const iou = intersection / (b1[2]*b1[3] + b2[2]*b2[3] - intersection);
                    
                    if (iou > 0.15) {
                        const speed1 = getSpeed(trackHistory[p1.id]);
                        const speed2 = getSpeed(trackHistory[p2.id]);
                        if (speed1 > 0.8 || speed2 > 0.8 || (speed1 + speed2) > 1.2) {
                            fightingIds.add(p1.id);
                            fightingIds.add(p2.id);
                        }
                    }
                }
            }
        }

        validPredictions.forEach(pred => {
            let colorType = 'primary';
            let alertTriggered = false;

            if (toggleWeapons.checked && ['knife', 'baseball bat', 'scissors'].includes(pred.class)) {
                colorType = 'danger';
                pushAlert(`Deadly Weapon Detected: ${pred.class}`, 'danger', true);
                alertTriggered = true;
                totalThreatsDetected++;
            } 
            else if (['cell phone', 'backpack', 'handbag', 'suitcase', 'bottle'].includes(pred.class)) {
                colorType = 'warning';
            }

            if (pred.class === 'person') {
                peopleCount++;
                const tracked = trackedPersons.find(t => t.pred === pred);
                
                if (tracked && trackHistory[tracked.id]) {
                    const history = trackHistory[tracked.id];
                    const speed = getSpeed(history);
                    const [x, y, w, h] = pred.bbox;
                    
                    if (fightingIds.has(tracked.id)) {
                        colorType = 'danger'; 
                        pushAlert('Combat / Altercation Detected!', 'danger', true);
                        alertTriggered = true;
                        totalThreatsDetected++;
                    }
                    else if (toggleFalling.checked && w > h * 2.5 && w > 150) { 
                        // Velocity check to ensure they didn't just walk or sit down slowly
                        if (history.length >= 5) {
                            const dy = y - history[history.length - 5].y;
                            if (dy > 12) { // Must be moving downwards fast
                                colorType = 'warning'; 
                                pushAlert('Activity: Rapid Fall/Collapse Detected', 'warning', true);
                                alertTriggered = true;
                            }
                        }
                    }
                    else if (toggleRunning.checked && speed > 2.5) { // Extremely high speed check
                        colorType = 'warning'; 
                        pushAlert('Activity: High-Speed Sprinting', 'warning');
                        alertTriggered = true;
                    }
                    else if (toggleLoiter.checked && history.length > 25 && speed < 0.05) {
                        colorType = 'secondary'; 
                        if (Math.random() < 0.02) pushAlert('Activity: Person Loitering', 'warning');
                    }
                }
                
                if (!alertTriggered && colorType !== 'danger' && colorType !== 'secondary') {
                    colorType = 'success'; 
                }
            }

            drawingData.push({ 
                trackIdStr: pred.trackIdStr, 
                bbox: pred.bbox, 
                class: pred.class, 
                score: pred.score, 
                colorType: colorType 
            });
        });

        currentDrawState = { colorBoxes: drawingData, peopleCount: peopleCount };

    } catch (e) {
        console.warn("Detection error: ", e);
    }

    const intervalVal = parseInt(scanIntervalSelect.value) || 1;
    setTimeout(detectionLoop, intervalVal);
}

function smoothBoxes(newBoxes) {
    // Smoother EMA factor for much more realistic and fluid gliding.
    // 0.25 reacts slower but glides perfectly between missed frames.
    const alpha = 0.25; 
    const currentFrameIds = [];

    newBoxes.forEach(item => {
        const id = item.trackIdStr;
        currentFrameIds.push(id);

        if (!smoothedBoxes[id]) {
            smoothedBoxes[id] = { bbox: item.bbox, colorType: item.colorType, class: item.class, score: item.score };
        } else {
            const prev = smoothedBoxes[id].bbox;
            const curr = item.bbox;
            smoothedBoxes[id].bbox = [
                prev[0] * (1 - alpha) + curr[0] * alpha,
                prev[1] * (1 - alpha) + curr[1] * alpha,
                prev[2] * (1 - alpha) + curr[2] * alpha,
                prev[3] * (1 - alpha) + curr[3] * alpha
            ];
            smoothedBoxes[id].colorType = item.colorType;
            smoothedBoxes[id].score = item.score;
        }
    });

    for (const id in smoothedBoxes) {
        if (!currentFrameIds.includes(id)) {
            // Give boxes a longer grace period before vanishing to accommodate custom Scan Intervals
            // We'll decay them out
            delete smoothedBoxes[id];
        }
    }
}


function renderLoop() {
    if (isModelLoaded && canvas.width !== video.videoWidth && video.videoWidth > 0 && !video.paused) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
    }

    if (!video.paused && canvas.width > 0) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        smoothBoxes(currentDrawState.colorBoxes);
    }

    for (const key in smoothedBoxes) {
        const box = smoothedBoxes[key];
        const [x, y, w, h] = box.bbox;
        const text = `${box.class} ${Math.round(box.score * 100)}%`;
        const color = THEME_COLORS[box.colorType] || THEME_COLORS.primary;

        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, w, h);
        
        ctx.fillStyle = color;
        ctx.font = '700 18px var(--font-body), sans-serif';
        const textWidth = ctx.measureText(text).width;
        
        ctx.beginPath();
        ctx.moveTo(x, y - 28);
        ctx.lineTo(x + textWidth + 15, y - 28);
        ctx.lineTo(x + textWidth + 5, y);
        ctx.lineTo(x, y);
        ctx.fill();

        ctx.fillStyle = THEME_COLORS.surface; 
        ctx.fillText(text, x + 5, y - 8);
    }

    peopleCountBadge.innerHTML = `<i class="fa-solid fa-users me-1"></i> SUB: ${currentDrawState.peopleCount}`;

    // Update Dashboard Metrics
    statFrames.innerText = totalScansAnalysis.toLocaleString();
    statThreats.innerText = totalThreatsDetected.toLocaleString();
    
    const diff = Math.floor((Date.now() - sessionStartTime) / 1000);
    const hTime = String(Math.floor(diff / 3600)).padStart(2, '0');
    const mTime = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
    const sTime = String(diff % 60).padStart(2, '0');
    statUptime.innerText = `${hTime}:${mTime}:${sTime}`;

    requestAnimationFrame(renderLoop);
}

// Data Source Toggling
dataSourceSelect.addEventListener('change', (e) => {
    if (e.target.value === 'file') {
        fileUploadContainer.classList.remove('d-none');
    } else {
        fileUploadContainer.classList.add('d-none');
        startWebcam();
    }
});

videoFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        startVideoFile(file);
    }
});

async function startWebcam() {
    if (currentStream) {
        currentStream.getTracks().forEach(t => t.stop());
        currentStream = null;
    }
    video.src = '';
    
    try {
        const loaderText = document.querySelector('.loader-text');
        if (loaderText) loaderText.innerText = 'AWAITING CAMERA PERMISSIONS (Check Browser Prompt)...';
        currentStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false
        });
        if (loaderText) loaderText.innerText = 'BOOTING NEURAL NETWORKS...';
        video.srcObject = currentStream;
        await video.play();
        pushAlert('Switched to Live Webcam stream', 'success');
    } catch (err) {
        systemLoader.classList.add('fade-out');
        pushAlert('Failed to lock onto Webcam. Please upload an MP4 instead.', 'danger');
    }
}

async function startVideoFile(file) {
    if (currentStream) {
        currentStream.getTracks().forEach(t => t.stop());
        currentStream = null;
    }
    video.srcObject = null;
    video.src = URL.createObjectURL(file);
    video.loop = true;
    await video.play();
    pushAlert(`Switched to Pre-recorded File: ${file.name}`, 'success');
}

// Initial Bootup
video.onloadedmetadata = async () => {
    if (!isModelLoaded) {
        try {
            await tf.setBackend('webgl');
            model = await cocoSsd.load();
            isModelLoaded = true;
            
            statusBadge.innerHTML = '<i class="fa-solid fa-check-circle"></i> SYS_ACTIVE';
            statusBadge.classList.add('active-status');
            
            document.getElementById('clearLogBtn').click();
            pushAlert('OPTIC LINK ESTABLISHED. Neural Model active.', 'success');
            
            systemLoader.classList.add('fade-out');
        } catch (e) {
            pushAlert('Model load failure.', 'danger');
            console.error(e);
            systemLoader.classList.add('fade-out');
        }
    }

    if (loopsStarted) return;
    loopsStarted = true;
    
    renderLoop();
    detectionLoop();
};

// Application Launcher
launchAppBtn.addEventListener('click', () => {
    landingView.classList.add('d-none');
    landingView.classList.remove('d-flex');
    
    systemLoader.classList.remove('d-none');
    systemLoader.classList.add('d-flex'); 
    systemLoader.classList.remove('fade-out');
    
    mainAppLayout.classList.remove('d-none');
    startWebcam(); // Boots camera and AI Model
});
