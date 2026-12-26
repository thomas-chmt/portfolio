// Added for the portfolio: a score, and comments for people who play too long.
const LINES = {
    10: 'You are still playing?',
    15: 'Still?',
    20: 'You know there is nothing behind this, right?',
    25: 'No prize. No secret level. Just pipes.',
    30: 'There is a whole city out there. With a bike.',
    35: 'You are playing a page header. A header.',
    40: 'Sir, this is a portfolio.',
    45: 'Your mouse has called a lawyer.',
    50: 'Halfway to 100. And then what?',
    55: 'Achievement unlocked: avoiding real life',
    60: 'Touch grass. Please.',
    65: 'One does not simply stop playing, I guess',
    70: 'Time spent here: not stonks',
    75: 'The bird has a family. Let it go home.',
    80: 'Even the pipes are bored',
    85: 'This is fine. (It is not fine.)',
    90: 'Turn back now. I mean it.',
    95: 'Do not get to 100. Do not.',
    100: 'WHAT ARE YOU DOING WITH YOUR LIFE?',
    105: '100 pipes. Zero life goals.',
    110: 'Skill issue. The skill is having a life.',
    115: 'Your ancestors survived wars for this',
    120: 'Emotional damage is all you will win here',
    130: 'Go on, put it on your CV',
    140: 'You could have learned the guitar by now',
    150: 'Congratulations. You wasted five whole minutes.',
    175: 'Even I stopped watching',
    200: 'OK. You win. There is still nothing.',
};
const scoreEl = document.getElementById('score'), trollEl = document.getElementById('troll');
let points = 0, crashed = false;

function say(text, harsh) {
    trollEl.textContent = text;
    trollEl.className = harsh ? 'harsh' : '';
    void trollEl.offsetWidth; // restarts the animation
    trollEl.classList.add('pop');
}
function comment() {
    if (LINES[points]) say(LINES[points], points >= 100);
    else if (points > 200 && points % 25 === 0) say('Still nothing.', true);
}
function countPipes() {
    if (scoreEl.hidden) { scoreEl.hidden = false; say(''); }
    const birdLeft = bird.offsetLeft;
    // Pipes come in pairs, top then bottom
    [...document.getElementsByClassName('pipe')].forEach((pipe) => {
        const right = parseFloat(pipe.style.left) + pipe.offsetWidth;
        if (!pipe.passed && right < birdLeft) {
            pipe.passed = true;
            if (pipe.style.top === '0px') { scoreEl.textContent = ++points; comment(); }
        }
        if (right < 0) pipe.remove();
    });
}
function showGameOver() {
    crashed = true;
    let best = points;
    try {
        best = Math.max(points, Number(localStorage.getItem('vtt-portfolio:flappy-best')) || 0);
        localStorage.setItem('vtt-portfolio:flappy-best', best);
    } catch { /* private browsing: no best score */ }
    const joke = points === 0 ? 'That was fast.' : points < 10 ? 'Maybe stick to the bike.' : points < 50 ? 'Finally. You are free.' : points < 100 ? 'All that for nothing.' : `${points} pipes. For this.`;
    say(`${joke} Best: ${best}. Click to try again`, points >= 100);
}
