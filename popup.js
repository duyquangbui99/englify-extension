const toggle = document.getElementById("toggle");
const statusText = document.getElementById("status-text");

function render(enabled) {
  toggle.checked = enabled;
  statusText.textContent = enabled ? "On" : "Off";
}

chrome.storage.local.get({ enabled: true }, ({ enabled }) => render(enabled));

toggle.addEventListener("change", () => {
  const enabled = toggle.checked;
  render(enabled);
  chrome.storage.local.set({ enabled });
});
