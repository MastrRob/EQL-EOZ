'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// The item card receives one item to draw and reports how big it came out.
contextBridge.exposeInMainWorld('eyeOfZommItemCard', {
    getState:() => ipcRenderer.invoke('eye-of-zomm:item-card', 'get-state'),
    size:value => ipcRenderer.invoke('eye-of-zomm:item-card', 'size', { serial:Number(value?.serial), width:Number(value?.width), height:Number(value?.height) }),
    onState:callback => {
        if (typeof callback !== 'function') return () => {};
        const listener = (_event, state) => callback(state);
        ipcRenderer.on('eye-of-zomm:item-card-state', listener);
        return () => ipcRenderer.removeListener('eye-of-zomm:item-card-state', listener);
    }
});
