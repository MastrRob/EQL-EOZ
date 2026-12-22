'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// The alert banner only receives the text to draw. It cannot send commands.
contextBridge.exposeInMainWorld('eyeOfZommBanner', {
    getState:() => ipcRenderer.invoke('eye-of-zomm:alert-banner', 'get-state'),
    onState:callback => {
        if (typeof callback !== 'function') return () => {};
        const listener = (_event, state) => callback(state);
        ipcRenderer.on('eye-of-zomm:alert-banner-state', listener);
        return () => ipcRenderer.removeListener('eye-of-zomm:alert-banner-state', listener);
    }
});
