export function formatAIResponse(rawText, score) {
    // 1. Bold keywords
    let formatted = rawText.replace(/\*\*(.*?)\*\*/g, '<span class="highlight-text">$1</span>');
    
    // 2. Add professional line breaks
    formatted = formatted.replace(/\n/g, '<br>');

    // 3. Add Point Badges
    formatted = formatted.replace(/(\d+\.\s)/g, '<br><span class="point-badge">POINT $1</span>');

    // 4. Determine Theme based on score
    let themeClass = 'report-low';
    if (score > 75) themeClass = 'report-high';
    else if (score > 40) themeClass = 'report-mid';

    return `<div class="report-card ${themeClass}">${formatted}</div>`;
}