/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { ControlSidebar } from './components/ControlSidebar';
import { ExportModal } from './components/ExportModal';
import { StudioStage } from './components/StudioStage';
import { TopBar, type SidebarTab } from './components/TopBar';
import { TransportDock } from './components/TransportDock';
import { INITIAL_CROP_RECT, useMediaStudio } from './hooks/useMediaStudio';

export default function App() {
  const studio = useMediaStudio();
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('sources');
  const [showExportModal, setShowExportModal] = useState(false);
  const [isTestingDictation, setIsTestingDictation] = useState(false);
  const [subtitleAnimReplayKey, setSubtitleAnimReplayKey] = useState(0);

  const activeNav = showExportModal
    ? 'recordings'
    : sidebarTab === 'camera'
      ? 'camera'
      : sidebarTab === 'subtitles'
        ? 'subtitles'
        : 'sources';

  const handleSelectNav = (nav: 'stage' | 'sources' | 'camera' | 'subtitles' | 'recordings') => {
    if (nav === 'recordings') {
      setShowExportModal(true);
      return;
    }
    setShowExportModal(false);
    if (nav === 'camera') setSidebarTab('camera');
    else if (nav === 'subtitles') setSidebarTab('subtitles');
    else if (nav === 'sources') setSidebarTab('sources');
  };

  const handleTopBarPrimary = () => {
    if (isTestingDictation) {
      studio.dictation.stopTestDictation();
      setIsTestingDictation(false);
    }
    if (studio.status === 'recording' || studio.status === 'paused') {
      studio.stopRecording();
    } else {
      studio.startRecording();
    }
  };

  const handleToggleTestDictation = () => {
    if (isTestingDictation) {
      studio.dictation.stopTestDictation();
      setIsTestingDictation(false);
    } else {
      studio.setSubtitleStyle((prev) => ({ ...prev, showPreviewOnStage: true }));
      setIsTestingDictation(true);
      studio.dictation.startTestDictation((text) => {
        studio.setSubtitleStyle((prev) => ({ ...prev, previewText: text }));
      });
    }
  };

  const latestLiveCueText =
    studio.dictation.interimText ||
    (studio.dictation.liveCues.length > 0
      ? studio.dictation.liveCues[studio.dictation.liveCues.length - 1].text
      : '');

  const activeClip = studio.activeClip;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0C0E12] text-[#F4F5F7]">
      <TopBar
        activeNav={activeNav}
        onSelectNav={handleSelectNav}
        status={studio.status}
        recordingsCount={studio.recordedClips.length}
        onPrimaryAction={handleTopBarPrimary}
      />

      {studio.errorMsg && (
        <div className="flex items-center justify-between gap-3 px-6 py-2.5 bg-red-950/70 border-b border-red-500/30 text-xs text-red-200 shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{studio.errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => studio.setErrorMsg(null)}
            className="p-1 rounded hover:bg-white/10 text-red-300"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Studio Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <StudioStage
            screenStream={studio.screenStream}
            cameraStream={studio.cameraStream}
            compositorCanvasRef={studio.compositorCanvasRef}
            hasScreenStream={studio.hasScreenStream}
            hasCameraStream={studio.hasCameraStream}
            screenDimensions={studio.screenDimensions}
            outputSize={studio.getTargetOutputSize()}
            captureMode={studio.captureMode}
            onChangeCaptureMode={studio.setCaptureMode}
            onSelectScreenSource={studio.selectScreenSource}
            cropRect={studio.cropRect}
            onChangeCropRect={studio.setCropRect}
            cameraConfig={studio.cameraConfig}
            onChangeCameraConfig={studio.setCameraConfig}
            status={studio.status}
            countdownValue={studio.countdownValue}
            subtitleStyle={studio.subtitleStyle}
            onChangeSubtitleStyle={studio.setSubtitleStyle}
            liveSubtitleText={latestLiveCueText}
            subtitleAnimReplayKey={subtitleAnimReplayKey}
          />

          <TransportDock
            status={studio.status}
            elapsedSec={studio.elapsedSec}
            nativeFormatLabel={studio.nativeFormat.label}
            qualityPreset={studio.qualityPreset}
            onChangeQualityPreset={studio.setQualityPreset}
            fps={studio.fps}
            onChangeFps={studio.setFps}
            useCountdown={studio.useCountdown}
            onChangeUseCountdown={studio.setUseCountdown}
            autoDownloadNative={studio.autoDownloadNative}
            onChangeAutoDownloadNative={studio.setAutoDownloadNative}
            onStart={() => {
              if (isTestingDictation) {
                studio.dictation.stopTestDictation();
                setIsTestingDictation(false);
              }
              studio.startRecording();
            }}
            onPause={studio.pauseRecording}
            onResume={studio.resumeRecording}
            onStop={studio.stopRecording}
          />
        </div>

        <ControlSidebar
          activeTab={sidebarTab}
          onChangeTab={(tab) => {
            setShowExportModal(false);
            setSidebarTab(tab);
          }}
          captureMode={studio.captureMode}
          onChangeCaptureMode={studio.setCaptureMode}
          hasScreenStream={studio.hasScreenStream}
          screenLabel={studio.screenLabel}
          screenDimensions={studio.screenDimensions}
          onSelectScreenSource={studio.selectScreenSource}
          cropRect={studio.cropRect}
          onResetCropRect={() => studio.setCropRect(INITIAL_CROP_RECT)}
          cameras={studio.cameras}
          microphones={studio.microphones}
          selectedMicId={studio.selectedMicId}
          onSelectMicId={studio.setSelectedMicId}
          onRefreshDevices={studio.refreshDevices}
          cameraConfig={studio.cameraConfig}
          onChangeCameraConfig={studio.setCameraConfig}
          systemAudio={studio.systemAudio}
          onChangeSystemAudio={studio.setSystemAudio}
          screenHasAudioTrack={studio.screenHasAudioTrack}
          micAudio={studio.micAudio}
          onChangeMicAudio={studio.setMicAudio}
          subtitleStyle={studio.subtitleStyle}
          onChangeSubtitleStyle={studio.setSubtitleStyle}
          dictationSupported={studio.dictation.isSupported}
          isListeningTest={isTestingDictation && studio.dictation.isListening}
          dictationError={studio.dictation.dictationError}
          onToggleTestDictation={handleToggleTestDictation}
          onReplaySubtitleAnim={() => setSubtitleAnimReplayKey((k) => k + 1)}
        />
      </div>

      {/* Post-recording Export, Subtitle Editor & Optional Conversion Modal */}
      {(showExportModal || activeClip !== null) && (
        <ExportModal
          clips={studio.recordedClips}
          activeClip={activeClip ?? studio.recordedClips[0] ?? null}
          subtitleStyle={studio.subtitleStyle}
          onUpdateClipSubtitles={studio.updateClipSubtitles}
          onSelectClip={(clip) => studio.setActiveClip(clip)}
          onClose={() => {
            setShowExportModal(false);
            studio.setActiveClip(null);
          }}
        />
      )}
    </div>
  );
}
