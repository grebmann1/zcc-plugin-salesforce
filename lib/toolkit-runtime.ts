import type { ToolkitRuntime } from './tool-provider-contract.js';

/** The package binds this lazy import to one pinned, separately built SDK. */
export function toolkitRuntimeLoader(): () => Promise<ToolkitRuntime> {
  let loading: Promise<ToolkitRuntime> | undefined;
  return () => {
    loading ??= import('#salesforce-toolkit').catch(error => {
      loading = undefined;
      if (error?.code === 'ERR_MODULE_NOT_FOUND' || error?.code === 'ERR_PACKAGE_IMPORT_NOT_DEFINED') {
        throw Error('Salesforce toolkit runtime is missing. Rebuild or reinstall the Salesforce plugin.');
      }
      throw error;
    });
    return loading;
  };
}
