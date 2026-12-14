import { Injectable } from '@angular/core';
import { LocalGameStorage } from './local-game-storage';
import { StoredValues } from './stored-values';

/**
 * What stays with this device, whoever plays on it: the settings - sound,
 * controls, the graphics a device can afford. Always the browser's local
 * storage.
 */
@Injectable({ providedIn: 'root', useClass: LocalGameStorage })
export abstract class DeviceStorage extends StoredValues {}
