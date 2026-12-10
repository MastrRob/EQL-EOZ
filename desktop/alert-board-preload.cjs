'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// The alert board receives bounded presentation state and can only
// acknowledge alerts or open the main app. No filesystem, log or generic IPC.
contextBridge.exposeInMainWorld('eyeOfZommBoard', {
    getState:() => ipcRenderer.invoke('eye-of-zomm:alert-board', 'get-state'),
    acknowledge:id => ipcRenderer.invoke('eye-of-zomm:alert-board', 'acknowledge', typeof id === 'string' ? id : ''),
    showMain:() => ipcRenderer.invoke('eye-of-zomm:alert-board', 'show-main'),
    onState:callback => {
        if (typeof callback !== 'function') return () => {};
        const listener = (_event, state) => callback(state);
        ipcRenderer.on('eye-of-zomm:alert-board-state', listener);
        return () => ipcRenderer.removeListener('eye-of-zomm:alert-board-state', listener);
    }
});
