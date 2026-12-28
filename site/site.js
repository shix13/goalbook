const photos = {
  voyage: 'Each island represents a month. Complete goals to add trees, houses and a gold flag.',
  week: 'Check off daily habits, follow your streaks and write a short review of your week.',
  goals: 'Group annual goals by category and track progress in workouts, books or hours.'
};
const screenImage = document.querySelector('#screen');
for (const button of document.querySelectorAll('[data-photo]')) {
  button.onclick = () => {
    const key = button.dataset.photo;
    document.querySelector('[aria-pressed=true]').setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    screenImage.src = document.querySelector('#full').href = key + '.png';
    screenImage.alt = button.textContent + ' screenshot. ' + photos[key];
    document.querySelector('figcaption').textContent = photos[key];
  };
}
document.querySelector('.watch').onclick = () => document.querySelector('video').play().catch(() => {});
