/** The block in the editor, without a build step. It shows the cover; the page shows the record. */
(({ blocks, blockEditor, components, element, i18n }) => {
  const { createElement: h, Fragment } = element;
  const { __ } = i18n;
  const { InspectorControls, MediaUpload, MediaUploadCheck, useBlockProps } = blockEditor;
  const { Button, PanelBody, Placeholder, SelectControl, TextControl, ToggleControl } = components;

  const picture = (label, value, set) =>
    h(
      MediaUploadCheck,
      null,
      h(MediaUpload, {
        allowedTypes: ['image'],
        onSelect: ({ url }) => set(url),
        render: ({ open }) =>
          h(
            'p',
            null,
            h(Button, { variant: 'secondary', onClick: open }, label),
            value && h(Button, { variant: 'link', onClick: () => set('') }, __('Remove', 'grooveframe')),
          ),
      }),
    );
  const choice = (value, label) => ({ value, label });

  blocks.registerBlockType('grooveframe/record', {
    edit: ({ attributes, setAttributes }) => {
      const set = (name) => (value) => setAttributes({ [name]: value });
      const { front, back, label, vinyl, packaging, camera, film, alt } = attributes;
      return h(
        Fragment,
        null,
        h(
          InspectorControls,
          null,
          h(
            PanelBody,
            { title: __('Record', 'grooveframe') },
            picture(__('Front cover', 'grooveframe'), front, set('front')),
            picture(__('Back cover', 'grooveframe'), back, set('back')),
            picture(__('Label', 'grooveframe'), label, set('label')),
            h(TextControl, {
              label: __('Vinyl colours', 'grooveframe'),
              help: '#c93a22 #efe3c8',
              value: vinyl,
              onChange: set('vinyl'),
            }),
            h(SelectControl, {
              label: __('Packaging', 'grooveframe'),
              value: packaging,
              options: [
                choice('sleeve', __('Sleeve', 'grooveframe')),
                choice('gatefold', __('Gatefold', 'grooveframe')),
                choice('box', __('Box', 'grooveframe')),
                choice('none', __('None', 'grooveframe')),
              ],
              onChange: set('packaging'),
            }),
            h(SelectControl, {
              label: __('View', 'grooveframe'),
              value: camera,
              options: [
                choice('three-quarter', __('At an angle', 'grooveframe')),
                choice('front', __('Front', 'grooveframe')),
                choice('record-out', __('Record beside its sleeve', 'grooveframe')),
              ],
              onChange: set('camera'),
            }),
            h(ToggleControl, {
              label: __('Sealed in film', 'grooveframe'),
              checked: film,
              onChange: set('film'),
            }),
            h(TextControl, {
              label: __('Description for people who cannot see it', 'grooveframe'),
              value: alt,
              onChange: set('alt'),
            }),
          ),
        ),
        h(
          'div',
          useBlockProps(),
          front
            ? h('img', { src: front, alt, style: { aspectRatio: '1', width: '100%' } })
            : h(
                Placeholder,
                { icon: 'album', label: __('Vinyl record', 'grooveframe') },
                picture(__('Choose the front cover', 'grooveframe'), front, set('front')),
              ),
        ),
      );
    },
    save: () => null,
  });
})(window.wp);
