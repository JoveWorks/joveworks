import '@xyflow/react/dist/style.css';
import './styles.css';

import { App } from './App';

// Every domain's canvas part (`domains.ts` explains the split): node views,
// palette and quick-add entries, which only the editor route needs.
import.meta.glob('../../../domains/*/editor.tsx', { eager: true });

export default App;
