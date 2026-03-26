import { Config } from '@stencil/core';

export const config: Config = {
  namespace: 'mwork',
  outputTargets: [
    {
      type: 'dist',
      esmLoaderPath: '../loader',
    },
    {
      type: 'dist-custom-elements',
      customElementsExportBehavior: 'auto-define-custom-elements',
      externalRuntime: false,
    },
    {
      type: 'docs-readme',
    },
    {
      type: 'www',
      serviceWorker: null, // disable service workers
      copy: [
        { src: 'components/basic-interpreter/basic-scripts', dest: 'components/basic-interpreter/basic-scripts' }
      ]
    },
  ],
};
