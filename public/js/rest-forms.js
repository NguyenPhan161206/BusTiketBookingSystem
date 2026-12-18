(() => {
  'use strict';

  function valuesFor(form, submitter) {
    const values = new FormData(form, submitter);
    values.delete('_csrf');
    const body = Object.fromEntries(values);
    for (const key of ['seatCodes', 'passengerNames']) {
      if (form.dataset.array === key) body[key] = values.getAll(key);
    }
    for (const input of form.querySelectorAll('input[type="checkbox"][data-api-boolean]')) {
      body[input.name] = input.checked;
    }
    if (form.dataset.apiAction) body.action = form.dataset.apiAction;
    if (form.dataset.tripId) body.tripId = form.dataset.tripId;
    return body;
  }

  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (event.defaultPrevented || !form.matches('form[data-rest-url]')) return;
    event.preventDefault();
    if (form.dataset.submitting) return;
    const body = valuesFor(form, event.submitter);
    const method = form.dataset.restMethod || 'POST';
    const result = await submit(form, method, body, event.submitter);
    if (!result) return;
    const data = result.data || {};
    const target = form.dataset.restNext || window.location.pathname + window.location.search;
    window.location.assign(
      (target === '@login' ? data.redirectTo || '/' : target)
        .replace('{id}', encodeURIComponent(data.id ?? ''))
        .replace('{code}', encodeURIComponent(data.code ?? '')),
    );
  });

  async function submit(form, method, body, button) {
    let feedback = form.querySelector('[data-rest-feedback]');
    if (!feedback) {
      feedback = document.createElement('p');
      feedback.dataset.restFeedback = '';
      feedback.className = 'alert alert-danger w-100';
      feedback.setAttribute('role', 'alert');
      form.prepend(feedback);
    }
    form.dataset.submitting = 'true';
    feedback.hidden = true;
    if (button) button.disabled = true;
    try {
      const result = await window.api(form.dataset.restUrl, { method, body });
      if (result.success) return result;
      feedback.textContent = result.message || 'Thao tác chưa hoàn tất.';
      feedback.hidden = false;
      if (result.errors?.unverified) {
        const resend = document.querySelector('[data-verification-resend]');
        if (resend) {
          resend.hidden = false;
          resend.querySelector('[name=email]').value = body.email;
        }
      }
      return null;
    } finally {
      delete form.dataset.submitting;
      if (button) button.disabled = false;
    }
  }

  document.querySelectorAll('[data-api-entity]').forEach(async (container) => {
    const response = await window.api(container.dataset.apiEntity);
    if (!response.success) return;
    const data = response.data;
    for (const node of container.querySelectorAll('[data-api-field]')) {
      const value = node.dataset.apiField.split('.').reduce((row, key) => row?.[key], data);
      if (value === undefined || value === null) continue;
      if (
        node instanceof HTMLInputElement ||
        node instanceof HTMLSelectElement ||
        node instanceof HTMLTextAreaElement
      ) {
        if (!node.matches(':focus') && !node.dataset.edited)
          node.value = typeof value === 'boolean' ? (value ? '1' : '0') : value;
      } else {
        node.textContent = value;
      }
    }
  });

  document.addEventListener('input', (event) => {
    if (event.target.matches('[data-api-field]')) event.target.dataset.edited = '1';
  });
})();
