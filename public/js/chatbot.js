(function () {
  'use strict';

  const widget = document.querySelector('[data-chatbot]');
  if (!widget) return;

  const panel = widget.querySelector('#chatbot-panel');
  const toggle = widget.querySelector('[data-chatbot-toggle]');
  const close = widget.querySelector('[data-chatbot-close]');
  const log = widget.querySelector('[data-chatbot-log]');
  const modes = widget.querySelectorAll('[data-chatbot-mode]');
  const panes = widget.querySelectorAll('[data-chatbot-pane]');
  const sendButtons = panel.querySelectorAll('button[type=submit]');
  const loginLink = { label: 'Đăng nhập để xem vé', href: '/assistant/booking' };
  const useForms = 'Bạn có thể dùng Tìm chuyến, Hỏi chính sách hoặc Tra cứu vé.';
  const viewport = window.visualViewport;

  function fitVisibleViewport() {
    if (!viewport || panel.hidden || viewport.scale !== 1) return;
    const bottomInset = Math.max(
      0,
      document.documentElement.clientHeight - viewport.height - viewport.offsetTop,
    );
    widget.style.setProperty('--chatbot-keyboard-inset', `${bottomInset}px`);
    widget.style.setProperty('--chatbot-viewport-height', `${viewport.height}px`);
  }

  viewport?.addEventListener('resize', fitVisibleViewport);
  viewport?.addEventListener('scroll', fitVisibleViewport);

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Thu gọn Trợ lý Bus Ticket' : 'Mở Trợ lý Bus Ticket');
    if (open) fitVisibleViewport();
    else {
      widget.style.removeProperty('--chatbot-keyboard-inset');
      widget.style.removeProperty('--chatbot-viewport-height');
    }
    const focusTarget = open ? close : toggle;
    focusTarget.focus({ preventScroll: true });
  }

  function selectMode(name, focus = true) {
    for (const mode of modes)
      mode.setAttribute('aria-pressed', String(mode.dataset.chatbotMode === name));
    for (const pane of panes) {
      pane.hidden = pane.dataset.chatbotPane !== name;
      if (!pane.hidden && focus) pane.querySelector('input, a')?.focus();
    }
  }

  function appendText(parent, tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  }

  function appendLink(parent, label, href) {
    appendText(parent, 'a', label).href = href;
  }

  function message(text, customer = false) {
    const element = document.createElement('div');
    element.className = customer ? 'chatbot-message chatbot-user' : 'chatbot-message';
    appendText(element, 'p', text);
    log.append(element);
    log.scrollTop = log.scrollHeight;
    return element;
  }

  function showReply(reply, pending) {
    pending.querySelector('p').textContent = reply.message || 'Bạn vui lòng thử lại.';
    const { entries = [], links = [] } = reply.data || {};
    for (const { title, details, href } of entries) {
      const entry = document.createElement('div');
      entry.className = 'chatbot-entry';
      if (href) appendLink(entry, title, href);
      else appendText(entry, 'strong', title);
      for (const detail of details) appendText(entry, 'p', detail);
      pending.append(entry);
    }
    const replyLinks = reply.status === 401 ? [loginLink] : links;
    if (replyLinks.length) {
      const group = document.createElement('div');
      group.className = 'chatbot-links';
      for (const { label, href } of replyLinks) appendLink(group, label, href);
      pending.append(group);
    }
    log.scrollTop = log.scrollHeight;
    const replyTop = pending.getBoundingClientRect().top - log.getBoundingClientRect().top;
    log.scrollTop += Math.min(0, replyTop - 12);
  }

  function openReplyForm({ mode, fields }) {
    const pane = [...panes].find((item) => item.dataset.chatbotPane === mode);
    if (!pane) return;
    for (const input of pane.querySelectorAll('input')) {
      if (Object.hasOwn(fields, input.name)) input.value = fields[input.name];
    }
    selectMode(mode, !panel.hidden);
  }

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  close.addEventListener('click', () => setOpen(false));
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  });
  for (const mode of modes) {
    mode.addEventListener('click', () => selectMode(mode.dataset.chatbotMode));
  }

  let sending = false;
  panel.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    const form = event.target;
    const body = Object.fromEntries(new FormData(form));
    const natural = body.message !== undefined;
    let summary = 'Tra cứu mã đặt chỗ';
    if (natural) summary = body.message.trim();
    if (body.question !== undefined) summary = body.question.trim();
    if (body.from !== undefined) {
      summary = [`${body.from.trim()} → ${body.to.trim()}`, body.date].filter(Boolean).join(' · ');
    }
    const sent = summary ? message(summary, true) : null;
    const pending = message('Đang tìm thông tin…');
    sending = true;
    for (const button of sendButtons) button.setAttribute('aria-disabled', 'true');
    try {
      const reply = await window.api(form.getAttribute('action'), { method: 'POST', body });
      if (natural && !reply.success) reply.message = `${reply.message || ''} ${useForms}`.trim();
      if (natural && reply.data?.mode === 'booking' && sent) {
        sent.querySelector('p').textContent = 'Tra cứu vé';
      }
      if (reply.data?.mode && !form.closest('[data-chatbot-pane]').hidden) {
        openReplyForm(reply.data);
      }
      showReply(reply, pending);
      if (reply.success) {
        const input = form.elements.message || form.elements.question || form.elements.code;
        if (input && input.value === body[input.name]) input.value = '';
      }
    } finally {
      sending = false;
      for (const button of sendButtons) button.removeAttribute('aria-disabled');
    }
  });

  toggle.hidden = false;
  const launch = new URLSearchParams(window.location.search).get('assistant');
  if (launch === '1' || launch === 'booking') {
    if (launch === 'booking') selectMode('booking', false);
    setOpen(true);
  }
})();
