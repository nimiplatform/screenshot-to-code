import { editorText } from '../../lib/editor-language';
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/button";
import { ScreenRecorderState } from "../../types";
import { blobToBase64DataUrl } from "./utils";
import toast from "react-hot-toast";
import OutputSettingsSection from "../settings/OutputSettingsSection";
import { DesignSystemSelectorProps } from "../settings/DesignSystemSelector";
import { Stack } from "../../lib/stacks";

interface Props {
  screenRecorderState: ScreenRecorderState;
  setScreenRecorderState: (state: ScreenRecorderState) => void;
  generateCode: (
    referenceImages: string[],
    inputMode: "image" | "video"
  ) => void;
  stack: Stack;
  setStack: (stack: Stack) => void;
  designSystem?: DesignSystemSelectorProps;
}

function ScreenRecorder({
  screenRecorderState,
  setScreenRecorderState,
  generateCode,
  stack,
  setStack,
  designSystem,
}: Props) {
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mounted = useRef(false);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, []);
  const [screenRecordingDataUrl, setScreenRecordingDataUrl] = useState<
    string | null
  >(null);

  const startScreenRecording = async () => {
    try {
      if (!MediaRecorder.isTypeSupported('video/mp4')) throw new Error('This browser cannot record MP4. Upload an MP4 screen recording instead.');
      setChoosing(true);
      // Get only the visual reference selected by the user.
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;

      const options = { mimeType: "video/mp4" };
      const mediaRecorder = new MediaRecorder(stream, options);
      recorderRef.current = mediaRecorder;

      const chunks: BlobPart[] = [];

      mediaRecorder.ondataavailable = (e: BlobEvent) => chunks.push(e.data);

      // When media recorder is stopped, create a data URL
      const stop = () => { if (mediaRecorder.state === 'recording') mediaRecorder.stop(); };
      const timer = setTimeout(stop, 30_000);
      stream.getVideoTracks()[0]?.addEventListener('ended', stop, { once:true });
      mediaRecorder.onstop = async () => {
        clearTimeout(timer);
        stream.getTracks().forEach(track => track.stop());
        recorderRef.current = null;
        streamRef.current = null;
        if (!mounted.current) return;
        const completeBlob = new Blob(chunks, { type: options.mimeType });

        try {
          if (!completeBlob.size || completeBlob.size > 20 * 1024 * 1024) throw new Error('Record a nonempty clip under 20 MiB.');
          const dataUrl = await blobToBase64DataUrl(completeBlob);
          if (mounted.current) {
            setScreenRecordingDataUrl(dataUrl);
            setScreenRecorderState(ScreenRecorderState.FINISHED);
          }
        } catch (error) {
          if (mounted.current) {
            setScreenRecorderState(ScreenRecorderState.INITIAL);
            toast.error(error instanceof Error ? error.message : 'Could not read the recording.');
          }
        }
      };

      // Start recording
      mediaRecorder.start();
      setScreenRecorderState(ScreenRecorderState.RECORDING);
    } catch (error) {
      streamRef.current?.getTracks().forEach(track => track.stop());
      if (mounted.current) toast.error(error instanceof Error ? error.message : 'Could not start screen recording');
    } finally {
      if (mounted.current) setChoosing(false);
    }
  };

  const stopScreenRecording = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    streamRef.current?.getTracks().forEach(track => track.stop());
  };

  const kickoffGeneration = () => {
    if (screenRecordingDataUrl) {
      generateCode([screenRecordingDataUrl], "video");
    } else {
      toast.error("Screen recording does not exist. Please try again.");
    }
  };

  return (
    <div className="flex items-center justify-center my-3">
      {screenRecorderState === ScreenRecorderState.INITIAL && (
        <Button disabled={choosing} onClick={startScreenRecording}>{editorText("Record screen","录制屏幕")}</Button>
      )}

      {screenRecorderState === ScreenRecorderState.RECORDING && (
        <div className="flex items-center flex-col gap-y-4">
          <div className="flex items-center mr-2 text-xl gap-x-1">
            <span className="block h-10 w-10 bg-red-600 rounded-full mr-1 animate-pulse"></span>
            <span>Recording...</span>
          </div>
          <Button onClick={stopScreenRecording}>Finish Recording</Button>
        </div>
      )}

      {screenRecorderState === ScreenRecorderState.FINISHED && (
        <div className="flex items-center flex-col gap-y-4 w-full max-w-md">
          <div className="flex items-center mr-2 text-xl gap-x-1">
            <span>Screen Recording Captured.</span>
          </div>
          {screenRecordingDataUrl && (
            <video
              muted
              autoPlay
              loop
              className="w-full border border-gray-200 rounded-md"
              src={screenRecordingDataUrl}
            />
          )}
          <div className="w-full">
            <OutputSettingsSection
              stack={stack}
              setStack={setStack}
              designSystem={designSystem}
            />
          </div>
          <div className="flex gap-x-2 w-full">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() =>
                setScreenRecorderState(ScreenRecorderState.INITIAL)
              }
            >
              Re-record
            </Button>
            <Button className="flex-1" onClick={kickoffGeneration}>Generate</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default ScreenRecorder;
