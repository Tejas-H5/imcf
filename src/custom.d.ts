interface ImportMeta {
    env: {
        IS_PROD?: boolean;
    },
}

interface Window {
    onHotReload?: () => Promise<void>;
    scriptLength?: number;
    thing?: any;
}
