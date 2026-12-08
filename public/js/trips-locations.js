/**
 * Location autocomplete shared by the home and trip search forms.
 */
(function () {
  'use strict';

  window.initTripLocationAutocomplete = function (selector, hiddenInput, options) {
    var library = window['@algolia/autocomplete-js'];
    var container = document.querySelector(selector);
    if (!library || typeof library.autocomplete !== 'function' || !container || !hiddenInput) {
      return null;
    }

    var input;
    var templates = {
      item: function (params) {
        var item = params.item;
        return params.html`<div class="py-1">
          <div class="d-flex justify-content-between align-items-center gap-2">
            <span class="fw-semibold">${item.name}</span>
            <span class="badge text-bg-light border text-secondary">${item.typeLabel}</span>
          </div>
          <div class="small text-muted">${item.subtitle || ''}</div>
        </div>`;
      },
    };
    if (options.noResultsText) {
      templates.noResults = function () {
        return options.noResultsText;
      };
    }

    return library.autocomplete({
      container: selector,
      classNames: options.classNames,
      placeholder: options.placeholder,
      openOnFocus: true,
      translations: { detachedCancelButtonText: 'Đóng' },
      initialState: { query: hiddenInput.value || '' },
      getInputProps: function (params) {
        input = params.inputElement;
        return Object.assign({}, params.props, {
          onBlur: function (event) {
            // Each field must dismiss independently when focus leaves its desktop input.
            if (
              !event.currentTarget.closest('.aa-DetachedContainer') &&
              !container.contains(event.relatedTarget)
            ) {
              // Algolia's Tab handler also cancels pending suggestions and preserves the query.
              params.props.onKeyDown(new KeyboardEvent('keydown', { key: 'Tab' }));
            }
          },
        });
      },
      shouldPanelOpen: function (params) {
        // The mobile dialog removes its input when dismissed.
        if (!input || !input.isConnected) return false;
        return (
          Boolean(input.closest('.aa-DetachedContainer') || options.noResultsText) ||
          params.state.collections.some(function (collection) {
            return collection.items.length > 0;
          })
        );
      },
      onStateChange: function (params) {
        hiddenInput.value = params.state.query || '';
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
            templates: templates,
          },
        ];
      },
    });
  };
})();
