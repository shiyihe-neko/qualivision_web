import React from 'react';
import {version} from '../package.json';

export const appVersion=version;

export default function StudioBrand(){
  return <div className="studio-brand">
    <img src="./favicon.svg?v=q3" width={31} height={31} alt=""/>QualiVision
  </div>;
}
