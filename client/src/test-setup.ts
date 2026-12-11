import { configure } from '@testing-library/react';

// The default 1s is tight when a busy machine or CI runner renders MUI dialogs.
configure({ asyncUtilTimeout: 4000 });
