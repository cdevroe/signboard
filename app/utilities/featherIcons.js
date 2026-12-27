// feather.replace() parses SVG text for every icon on every render. Boards
// repeat a few icons thousands of times, so parse each one once and clone it.
function installFeatherIconCache(source, doc) {
  const templates = new Map();
  source.replace = () => {
    for (const placeholder of doc.querySelectorAll('[data-feather]')) {
      const name = placeholder.getAttribute('data-feather');
      if (!source.icons[name]) {
        console.warn(`feather: '${name}' is not a valid icon`);
        continue;
      }
      if (!templates.has(name)) {
        const parsed = new DOMParser().parseFromString(source.icons[name].toSvg(), 'image/svg+xml');
        templates.set(name, doc.importNode(parsed.documentElement, true));
      }
      const svg = templates.get(name).cloneNode(true);
      for (const { name: attribute, value } of placeholder.attributes) {
        if (attribute === 'class') svg.classList.add(...placeholder.classList);
        else if (attribute !== 'data-feather') svg.setAttribute(attribute, value);
      }
      placeholder.replaceWith(svg);
    }
  };
}

if (typeof feather !== 'undefined' && feather && feather.icons) {
  installFeatherIconCache(feather, document);
}
