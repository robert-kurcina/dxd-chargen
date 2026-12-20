# Contextual help in the Forge

Use `ContextHelp` from `@/components/context-help` beside the value or heading it explains. Keep the current value, errors, required actions and consequences of edits visible. Move optional explanations, breakdowns and examples into help when they crowd a screen.

Supply a specific `title` and put the full explanation in the children. For lengthy guides, pass a short `preview` for desktop hover. Keep the preview free of interactive controls. Place the icon alongside other buttons, never inside them.

The component provides the anchored tooltip, modal, keyboard activation, dismiss controls and focus return. Check the control in a locked section and at narrow widths. Opening help should leave the surrounding layout unchanged.
