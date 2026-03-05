// ============================================
// Vibe Studio — Landing Page Logic
// ============================================

const urlForm = document.getElementById('urlForm');
const urlInput = document.getElementById('urlInput');
const generateBtn = document.getElementById('generateBtn');
const loadingOverlay = document.getElementById('loadingOverlay');
const loadingText = document.getElementById('loadingText');
const loadingSubtext = document.getElementById('loadingSubtext');
const loadingBar = document.getElementById('loadingBar');
const toast = document.getElementById('toast');

const loadingSteps = [
    { text: 'Analyzing your website...', sub: 'Scraping company details and images', delay: 0 },
    { text: 'Extracting company info...', sub: 'Finding name, logo, phone, address', delay: 5000 },
    { text: 'Collecting images...', sub: 'Downloading high-quality images from your site', delay: 12000 },
    { text: 'Building your ad...', sub: 'Preparing the studio editor', delay: 20000 },
];

function showToast(message, type = 'error') {
    toast.textContent = message;
    toast.className = 'toast ' + type + ' show';
    setTimeout(() => toast.classList.remove('show'), 4000);
}

urlForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = urlInput.value.trim();
    if (!url) return;

    // Show loading
    loadingOverlay.classList.add('active');
    loadingBar.style.animation = 'none';
    loadingBar.offsetHeight; // reflow
    loadingBar.style.animation = '';

    // Cycle through loading steps
    let stepIndex = 0;
    const stepInterval = setInterval(() => {
        stepIndex++;
        if (stepIndex < loadingSteps.length) {
            loadingText.textContent = loadingSteps[stepIndex].text;
            loadingSubtext.textContent = loadingSteps[stepIndex].sub;
        }
    }, 6000);

    try {
        generateBtn.disabled = true;
        generateBtn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="spin-icon">
        <circle cx="12" cy="12" r="10" stroke-dasharray="60" stroke-dashoffset="20"/>
      </svg>
      Generating...
    `;

        const response = await fetch('/api/scrape', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
        });

        clearInterval(stepInterval);

        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Scraping failed');
        }

        const data = await response.json();

        // Store in sessionStorage for studio page
        sessionStorage.setItem('vibeStudioData', JSON.stringify(data));

        // Loading complete animation
        loadingText.textContent = 'Ready!';
        loadingSubtext.textContent = 'Opening the studio editor...';
        loadingBar.style.width = '100%';
        loadingBar.style.animation = 'none';

        // Navigate to studio
        setTimeout(() => {
            window.location.href = '/studio';
        }, 800);

    } catch (error) {
        clearInterval(stepInterval);
        loadingOverlay.classList.remove('active');
        showToast(error.message);
        generateBtn.disabled = false;
        generateBtn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M5 12h14M12 5l7 7-7 7"/>
      </svg>
      Generate Ad
    `;
    }
});
