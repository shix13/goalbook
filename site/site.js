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

// A cached Pages response can outlive a release. Keep the static links if GitHub is offline.
async function refreshDownloads() {
  const repo = 'shix13/goalbook';
  const response = await fetch('https://api.github.com/repos/' + repo + '/releases/latest', {credentials: 'omit'});
  if (!response.ok) return;
  const {tag_name: tag, assets} = await response.json();
  if (!/^v\d+\.\d+(\.\d+)?$/.test(tag)) return;
  const suffixes = {mac:'Mac-Universal.dmg', windows:'Windows-x64-Setup.exe', linux:'Linux.deb'};
  const links = [...document.querySelectorAll('[data-os]')].map(button => {
    const name = 'Goalbook-' + tag.slice(1) + '-' + suffixes[button.dataset.os];
    if (!assets.some(asset => asset.name === name && asset.state === 'uploaded')) return null;
    return [button, 'https://github.com/' + repo + '/releases/download/' + tag + '/' + name];
  });
  if (links.includes(null)) return;
  for (const [button, href] of links) button.href = href;
  document.querySelector('#release').textContent = tag + ' · Release notes and checksums ↗';
}
refreshDownloads().catch(() => {});
