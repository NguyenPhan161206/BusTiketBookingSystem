'use strict';

const seatMap = document.querySelector('[data-seat-map]');

if (seatMap) {
  const seatForm = seatMap.querySelector('#hold-seats');
  const submitButton = seatForm?.querySelector('button[type="submit"]');
  const notice = seatMap.querySelector('[data-seat-notice]');
  const cells = seatMap.querySelectorAll('[data-seat-code]');
  const stateLabels = {
    available: 'Trống',
    pending: 'Đang giữ',
    paid: 'Đã đặt',
    unavailable: 'Không mở bán',
  };

  seatForm?.addEventListener('submit', (event) => {
    const selected = seatMap.querySelectorAll('input[name="seatCodes"]:checked').length;
    if (selected < 1 || selected > 8) {
      event.preventDefault();
      notice.textContent = 'Vui lòng chọn từ 1 đến 8 ghế.';
    }
  });

  const timer = window.setInterval(async () => {
    if (document.hidden) return;
    const result = await window.api(seatMap.dataset.seatMap);
    if (!result.success) {
      if (result.status === 409 || result.status === 404) {
        notice.textContent = 'Chuyến xe hiện không nhận đặt vé.';
        if (submitButton) submitButton.disabled = true;
        window.clearInterval(timer);
      }
      return;
    }

    let selectionChanged = false;
    const states = new Map(result.data.map(({ code, state }) => [code, state]));
    for (const cell of cells) {
      const state = states.get(cell.dataset.seatCode) || 'unavailable';
      cell.dataset.state = state;
      cell.querySelector('[data-seat-state]').textContent = stateLabels[state];
      const input = cell.querySelector('input');
      if (!input) continue;
      input.disabled = state !== 'available';
      if (input.disabled && input.checked) {
        input.checked = false;
        selectionChanged = true;
      }
    }
    if (selectionChanged) notice.textContent = 'Ghế bạn chọn vừa thay đổi. Vui lòng chọn lại.';
  }, 5000);
}

const hold = document.querySelector('[data-hold-until]');
if (hold) {
  const deadline = Date.parse(hold.dataset.holdUntil);

  function updateTime() {
    const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    if (seconds === 0) {
      hold.textContent = 'đã hết hạn';
      document.querySelectorAll('[data-requires-hold]').forEach((button) => {
        button.disabled = true;
      });
      return false;
    }
    const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
    const remainder = String(seconds % 60).padStart(2, '0');
    hold.textContent = minutes + ':' + remainder;
    return true;
  }

  if (updateTime()) {
    const timer = window.setInterval(() => {
      if (!updateTime()) window.clearInterval(timer);
    }, 1000);
  }
}
