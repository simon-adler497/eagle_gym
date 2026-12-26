// Eagle Gym — Dezenter KI-Gesundheitscheck & Coach Slide-Over Drawer

import { store } from '../store.js';
import { askAiHealthCoach } from '../services/gemini.js';

let isOpen = false;
let isLoading = false;

export function toggleCoachDrawer(forceState, ctx) {
  isOpen = typeof forceState === 'boolean' ? forceState : !isOpen;
  renderCoachDrawer(ctx);
}

export function renderCoachDrawer(ctx) {
  const backdrop = document.getElementById('ai-coach-backdrop');
  const drawer = document.getElementById('ai-coach-drawer');
  if (!backdrop || !drawer) return;

  if (!isOpen) {
    backdrop.classList.add('hidden');
    drawer.classList.add('hidden');
    return;
  }

  backdrop.classList.remove('hidden');
  drawer.classList.remove('hidden');

  const hasKey = Boolean(store.getGeminiApiKey());
  const msgs = store.state.coachMessages || [];

  drawer.innerHTML = `
    <div style="padding:16px 18px; border-bottom:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; gap:10px;">
      <div class="row" style="gap:10px;">
        <div style="width:32px;height:32px;border-radius:10px;background:var(--gold-soft);color:var(--gold);display:flex;align-items:center;justify-content:center;">
          <i data-lucide="sparkles" style="width:17px;height:17px;"></i>
        </div>
        <div>
          <div style="font-family:'Outfit',sans-serif; font-weight:700; font-size:15.5px;">Eagle KI-Coach</div>
          <div style="font-size:11.5px; color:var(--text-dim);">Gesundheitscheck & Rückfragen</div>
        </div>
      </div>
      <div class="row" style="gap:4px;">
        ${msgs.length ? `<button class="icon-btn" style="width:32px;height:32px;" id="coach-clear-btn" title="Chat leeren"><i data-lucide="trash-2" style="width:14px;height:14px;"></i></button>` : ''}
        <button class="icon-btn" style="width:32px;height:32px;" id="coach-close-btn" title="Schließen"><i data-lucide="x" style="width:16px;height:16px;"></i></button>
      </div>
    </div>

    <div class="coach-messages" id="coach-messages-scroll">
      ${!hasKey ? `
        <div class="stat-tile stack-sm" style="border-color:var(--gold-border);">
          <div style="font-weight:700; font-size:14px;">KI-Coach noch nicht aktiviert</div>
          <div style="font-size:13px; color:var(--text-muted);">
            Hinterlege einmalig deinen kostenlosen Gemini API-Key in den Einstellungen, dann wertet der Coach auf Knopfdruck deine Woche aus (Training, Makros, Mikros, Schlaf & VO2max).
          </div>
          <button class="btn btn-primary btn-sm" id="coach-goto-settings">Zu den Einstellungen</button>
        </div>
      ` : ''}

      ${msgs.length === 0 ? `
        <div class="stack-sm" style="margin-top:8px;">
          <div style="font-size:13.5px; color:var(--text-muted);">
            Klick auf einen Schnell-Check oder stell mir direkt eine Frage zu deinem Training, Muskelaufbau, Mikronährstoffen oder VO2max:
          </div>
          <button class="btn btn-primary btn-sm" data-quick-prompt="Mach einen kompakten Wochen-Gesundheitscheck anhand meiner echten Daten: Was läuft gut (Training, Makros, Mikros, Schlaf, Gewicht) und was sind meine 2–3 besten Hebel für nächste Woche?">
            <i data-lucide="clipboard-check"></i> Wochen-Gesundheitscheck starten
          </button>
          <button class="btn btn-secondary btn-sm" data-quick-prompt="Wie kann ich meine VO2max gezielt verbessern, ohne dass mein Muskelaufbau darunter leidet?">
            VO2max + Muskelaufbau kombinieren
          </button>
          <button class="btn btn-secondary btn-sm" data-quick-prompt="Welche Mikronährstoffe oder Protein-Ideen fehlen mir laut meinen letzten Tagen am ehesten?">
            Mikronährstoff- & Protein-Check
          </button>
        </div>
      ` : msgs.map((m) => `
        <div class="chat-bubble ${m.role}">${escapeHtml(m.content)}</div>
      `).join('')}

      ${isLoading ? `<div class="chat-bubble assistant" style="color:var(--text-dim);">Analysiere deine Daten...</div>` : ''}
    </div>

    <form id="coach-chat-form" style="padding:12px 14px; border-top:1px solid var(--border); display:flex; gap:8px;">
      <input type="text" id="coach-input" class="input" style="padding:9px 12px; font-size:13.5px;" placeholder="Frage an deinen Coach..." ${!hasKey || isLoading ? 'disabled' : ''} />
      <button type="submit" class="btn btn-primary btn-sm" ${!hasKey || isLoading ? 'disabled' : ''}>
        <i data-lucide="send"></i>
      </button>
    </form>
  `;

  if (window.lucide) window.lucide.createIcons();

  const scrollBox = drawer.querySelector('#coach-messages-scroll');
  if (scrollBox) scrollBox.scrollTop = scrollBox.scrollHeight;

  backdrop.onclick = () => toggleCoachDrawer(false, ctx);
  drawer.querySelector('#coach-close-btn')?.addEventListener('click', () => toggleCoachDrawer(false, ctx));
  drawer.querySelector('#coach-clear-btn')?.addEventListener('click', () => {
    store.clearCoachMessages();
    renderCoachDrawer(ctx);
  });
  drawer.querySelector('#coach-goto-settings')?.addEventListener('click', () => {
    toggleCoachDrawer(false, ctx);
    ctx.navigate('settings');
  });

  const sendPrompt = async (promptText) => {
    const clean = promptText.trim();
    if (!clean || isLoading) return;
    if (!store.getGeminiApiKey()) {
      ctx.toast('Bitte zuerst einen Gemini API-Key in den Einstellungen hinterlegen.', 'error');
      return;
    }
    const historyBefore = [...(store.state.coachMessages || [])];
    store.addCoachMessage('user', clean);
    isLoading = true;
    renderCoachDrawer(ctx);
    try {
      const reply = await askAiHealthCoach(store.getGeminiApiKey(), store.state, clean, historyBefore);
      store.addCoachMessage('assistant', reply);
    } catch (err) {
      store.addCoachMessage('assistant', `Fehler: ${err.message}`);
    } finally {
      isLoading = false;
      renderCoachDrawer(ctx);
    }
  };

  drawer.querySelectorAll('[data-quick-prompt]').forEach((b) => {
    b.addEventListener('click', () => sendPrompt(b.dataset.quickPrompt));
  });

  drawer.querySelector('#coach-chat-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = drawer.querySelector('#coach-input');
    if (inp?.value) sendPrompt(inp.value);
  });
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
