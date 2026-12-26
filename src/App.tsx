import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { GameTable } from './components/GameTable';
import { LandscapeShell } from './components/LandscapeShell';
import { Lobby } from './components/Lobby';
import { RulesModal } from './components/RulesModal';
import { WaitingRoom } from './components/WaitingRoom';
import { useGameSocket } from './hooks/useGameSocket';

export const App: React.FC = () => {
  const {
    connected,
    roomState,
    errorMsg,
    createRoom,
    joinRoom,
    updateSettings,
    addAI,
    removeAI,
    startGame,
    nextRound,
    playCards,
    pass,
    sendChat,
    leaveRoom,
  } = useGameSocket();

  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <LandscapeShell>
      <div className="h-full w-full relative overflow-hidden">
        {/* 全局错误轻提示 */}
        {errorMsg && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-2xl bg-rose-950/95 border border-rose-400/60 text-rose-100 text-xs sm:text-sm font-semibold shadow-2xl flex items-center gap-2 animate-float-in whitespace-nowrap max-w-[90%]">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="truncate">{errorMsg}</span>
          </div>
        )}

        {!roomState ? (
          <Lobby
            connected={connected}
            onCreateRoom={createRoom}
            onJoinRoom={joinRoom}
            onOpenRules={() => setRulesOpen(true)}
          />
        ) : roomState.phase === 'WAITING' ? (
          <WaitingRoom
            state={roomState}
            onUpdateSettings={updateSettings}
            onAddAI={addAI}
            onRemoveAI={removeAI}
            onStartGame={startGame}
            onLeaveRoom={leaveRoom}
            onOpenRules={() => setRulesOpen(true)}
          />
        ) : (
          <GameTable
            state={roomState}
            onPlayCards={playCards}
            onPass={pass}
            onNextRound={nextRound}
            onSendChat={sendChat}
            onLeaveRoom={leaveRoom}
            onOpenRules={() => setRulesOpen(true)}
          />
        )}

        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </div>
    </LandscapeShell>
  );
};

export default App;
