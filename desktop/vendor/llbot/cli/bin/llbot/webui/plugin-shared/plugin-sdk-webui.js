const m = globalThis.__LLBOT_WEBUI__.modules["@luckylillia-dev/plugin-sdk/webui"]
export default m.default ?? m
export const { useTheme, usePluginContext, usePluginStatus, usePluginConfig, SchemaForm, SchemaSettings, HostInput, PathInput, DurationInput, SelectInput, usePlugins, useBots, usePageView, useSidebar, StatusNotice, Slot, useSlotMatches, Icon, Lightbox, PluginMetaRow, PluginIcon } = m
