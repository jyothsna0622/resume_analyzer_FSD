async function uploadResume() {
    const fileInput = document.getElementById('resumeFile');
    const status = document.getElementById('uploadStatus');
    
    if (fileInput.files.length === 0) {
        alert("Please select a PDF file first");
        return;
    }

    status.innerText = "Uploading to AI Engine...";
    const formData = new FormData();
    formData.append('resume', fileInput.files[0]);

    try {
        const response = await fetch('http://localhost:3000/api/upload', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        status.innerText = "Resume Processed Successfully!";
    } catch (error) {
        status.innerText = "Upload failed.";
        console.error(error);
    }
}

async function analyze(featureName) {
    const output = document.getElementById('output');
    output.innerText = "AI is thinking...";

    try {
        const response = await fetch('http://localhost:3000/api/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: featureName, query: "Analyze based on resume context" })
        });
        const data = await response.json();
        output.innerText = data.result;
    } catch (error) {
        output.innerText = "Error fetching analysis.";
    }
}
async function uploadFile() {
    const file = document.getElementById('resumeFile').files[0];
    const formData = new FormData();
    formData.append('resume', file);

    const resp = await fetch('http://localhost:3000/api/upload-resume', {
        method: 'POST',
        body: formData
    });
    const data = await resp.json();
    alert("Resume Ingested!");
}

async function runAnalysis(type) {
    const output = document.getElementById('resultOutput');
    const query = document.getElementById('extraInput').value;
    const jd_text = document.getElementById('jdText').value;

    output.innerText = "Processing...";

    const resp = await fetch('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ type, query, jd_text })
    });
    const data = await resp.json();
    output.innerText = data.result;
}