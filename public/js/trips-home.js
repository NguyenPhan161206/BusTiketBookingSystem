/**
 * JavaScript cho Trang chủ (Module Trips):
 * - Khởi tạo Algolia Autocomplete cho ô Điểm đi và Điểm đến từ /api/locations
 * - Xử lý đảo chiều địa điểm
 */
(function () {
  'use strict';

  var autocompleteLib = window['@algolia/autocomplete-js'];
  if (!autocompleteLib || typeof autocompleteLib.autocomplete !== 'function') {
    return;
  }

  var autocomplete = autocompleteLib.autocomplete;

  function initLocationAutocomplete(containerSelector, hiddenInputId, placeholder) {
    var hiddenInput = document.getElementById(hiddenInputId);
    var container = document.querySelector(containerSelector);
    if (!container || !hiddenInput) return null;

    return autocomplete({
      container: containerSelector,
      placeholder: placeholder,
      openOnFocus: true,
      initialState: { query: hiddenInput.value || '' },
      onStateChange: function (props) {
        hiddenInput.value = props.state.query || '';
      },
      getSources: function () {
        return [
          {
            sourceId: 'locations',
            getItems: async function (params) {
              var res = await window.api(
                '/api/locations?q=' + encodeURIComponent(params.query || ''),
              );
              return res.success && Array.isArray(res.data) ? res.data : [];
            },
            getItemInputValue: function (params) {
              return params.item.value;
            },
            onSelect: function (params) {
              hiddenInput.value = params.item.value;
            },
            templates: {
              item: function (params) {
                var item = params.item;
                var html = params.html;
                return html`<div class="py-1">
                  <div class="d-flex justify-content-between align-items-center gap-2">
                    <span class="fw-semibold">${item.name}</span>
                    <span class="badge text-bg-light border text-secondary">${item.typeLabel}</span>
                  </div>
                  <div class="small text-muted">${item.subtitle || ''}</div>
                </div>`;
              },
              noResults: function () {
                return 'Không tìm thấy bến xe hoặc tỉnh/thành phù hợp';
              },
            },
          },
        ];
      },
    });
  }

  var fromInstance = initLocationAutocomplete(
    '#homeFromAutocomplete',
    'homeFromValue',
    'Nhập tỉnh/thành hoặc bến đi...',
  );
  var toInstance = initLocationAutocomplete(
    '#homeToAutocomplete',
    'homeToValue',
    'Nhập tỉnh/thành hoặc bến đến...',
  );

  var swapBtn = document.getElementById('homeSwapLocationsBtn');
  var fromHidden = document.getElementById('homeFromValue');
  var toHidden = document.getElementById('homeToValue');

  if (swapBtn && fromHidden && toHidden) {
    swapBtn.addEventListener('click', function () {
      var temp = fromHidden.value;
      fromHidden.value = toHidden.value;
      toHidden.value = temp;
      if (fromInstance && typeof fromInstance.setQuery === 'function') {
        fromInstance.setQuery(fromHidden.value);
      }
      if (toInstance && typeof toInstance.setQuery === 'function') {
        toInstance.setQuery(toHidden.value);
      }
    });
  }
})();
