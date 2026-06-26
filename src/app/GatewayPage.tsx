import React, { useState } from 'react';
import Welcome from '../pages/welcome';
import AppRoot from './app-root';

const STORAGE_KEY = 'qt_entered';

const GatewayPage: React.FC = () => {
    const [entered, setEntered] = useState(() => !!localStorage.getItem(STORAGE_KEY));

    const handleEnter = () => {
        localStorage.setItem(STORAGE_KEY, '1');
        setEntered(true);
    };

    if (entered) return <AppRoot />;
    return <Welcome onEnter={handleEnter} />;
};

export default GatewayPage;
