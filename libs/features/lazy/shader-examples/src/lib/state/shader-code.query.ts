import { Injectable, inject } from '@angular/core';
import { QueryEntity } from '@datorama/akita';
import { ShaderCode } from '../model/shader-code.model';
import { ShaderCodeState, ShaderCodeStore } from './shader-code.store';

@Injectable({
  providedIn: 'root',
})
export class ShaderCodeQuery extends QueryEntity<ShaderCodeState, ShaderCode> {
  constructor() {
    const store = inject(ShaderCodeStore);

    super(store);
  }
}
