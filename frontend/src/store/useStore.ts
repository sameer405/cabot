import * as React from 'react';
import { AppStore } from './Store';

export function useStore() {
	return React.useContext(AppStore);
}
