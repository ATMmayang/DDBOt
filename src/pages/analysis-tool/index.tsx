import React, { useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import './analysis-tool.scss';

const AnalysisTool = observer(() => {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const [isLoading, setIsLoading] = useState(true);

    const handleRefresh = () => {
        setIsLoading(true);
        if (iframeRef.current) {
            iframeRef.current.src = 'https://bot-analysis-tool-belex.web.app';
        }
    };

    const handleOpenNewTab = () => {
        window.open('https://bot-analysis-tool-belex.web.app', '_blank');
    };

    const handleIframeLoad = () => {
        setIsLoading(false);
    };

    return (
        <div className='analysis-tool'>
            <div className='analysis-tool__header'>
                <div className='analysis-tool__header-content'>
                    <h1 className='analysis-tool__title'>Bot Analysis Tool</h1>
                    <p className='analysis-tool__subtitle'>Monitor and analyze your bot performance in real-time</p>
                </div>
                <div className='analysis-tool__controls'>
                    <button 
                        className='analysis-tool__button analysis-tool__button--secondary'
                        onClick={handleRefresh}
                        title='Refresh the analysis tool'
                        aria-label='Refresh analysis tool'
                    >
                        <svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2'>
                            <path d='M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36M20.49 15a9 9 0 01-14.85 3.36' />
                        </svg>
                    </button>
                    <button 
                        className='analysis-tool__button analysis-tool__button--primary'
                        onClick={handleOpenNewTab}
                        title='Open in new tab'
                        aria-label='Open analysis tool in new tab'
                    >
                        <svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2'>
                            <path d='M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3' />
                        </svg>
                    </button>
                </div>
            </div>

            <div className='analysis-tool__container'>
                {isLoading && (
                    <div className='analysis-tool__loading'>
                        <div className='analysis-tool__spinner'></div>
                        <p className='analysis-tool__loading-text'>Loading analysis tool...</p>
                    </div>
                )}
                <div className='analysis-tool__iframe-container'>
                    <iframe
                        ref={iframeRef}
                        src='https://bot-analysis-tool-belex.web.app'
                        className='analysis-tool__iframe'
                        title='Bot Analysis Tool'
                        allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture'
                        allowFullScreen
                        onLoad={handleIframeLoad}
                        style={{ opacity: isLoading ? 0 : 1 }}
                    />
                </div>
            </div>
        </div>
    );
});

export default AnalysisTool;
