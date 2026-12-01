### Added

- A new agent can use one of twelve original hunter portraits. Choose a portrait under the color
  swatches on the Create agent screen, or pick a suggestion card that already uses one. The selected
  color tints the portrait glow. You can still upload your own picture in agent settings, and you
  can still pick a generated face there. Choosing a hunter on the phone replaces a custom photo.
  Apple Watch uses the hunter portrait when it can draw it, or that hunter's accent color if not.

### Changed

- The desktop app hides billing, hosted servers, phone linking, and other menus that a simple daily
  setup does not need. Set `SIMPLE_EVERYDAY_DESKTOP` to `false` in
  `packages/ui/src/simple-everyday-desktop.ts` to show them again.
