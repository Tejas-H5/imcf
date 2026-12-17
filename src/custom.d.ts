interface ImportMeta {
    env: {
        IS_PROD?: boolean;
    },
}

interface Window {
    onHotReload?: () => Promise<void>;
    hotReloadHint?: number;
    scriptLength?: number;
    thing?: any;
}
