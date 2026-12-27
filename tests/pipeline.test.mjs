import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

// Source guards for the Windows test suite. Timing, GPU lifetime and A/V sync
// still require the native engine on an iPhone.
const swift = (name) => readFileSync('modules/frame/ios/' + name + '.swift', 'utf8');
const frame = swift('FrameModule');
const session = swift('Session');
const policy = swift('SessionPolicy');
const movie = swift('Movie');
const photo = swift('Photo');
const preview = swift('PreviewRenderer');
const pacing = swift('PreviewPacing');
const thumbnails = swift('Thumbnail');

test('source inspection: native readiness and terminal failures share the revision gate', () => {
  assert.match(
    session,
    /lifecycle\.transition\(state,[\s\S]*"sessionState":state\.rawValue[\s\S]*emitConfiguration\(info\)/,
  );
  assert.match(session, /transitionSession\(\.running\)[\s\S]*if announceConfiguration/);
  assert.match(session, /transitionSession\(\.failed,error:/);
  assert.match(
    frame,
    /func emitConfiguration[\s\S]*self\.viewRevision == revision[\s\S]*self\.onStatus/,
  );
  assert.doesNotMatch(swift('Manual'), /"ready":true/);
  const screen = readFileSync('src/features/camera/CameraScreen.tsx', 'utf8');
  assert.match(
    screen,
    /sessionStatus\(s.sessionState, s.sessionError\)[\s\S]*label="Retry"[\s\S]*retry\(revision \+ 1\)/,
  );
});

test('source inspection: every command rejects or dispatches to the ID-scoped recording path', () => {
  const direct = swift('Direct');
  assert.doesNotMatch(frame + movie + direct, /toggleMovie|toggleDirect|AsyncFunction\("record"\)/);
  for (const command of ['start', 'stop']) {
    assert.ok(frame.includes('AsyncFunction("' + command + 'Recording")'));
    assert.ok(frame.includes('view.rejectRecording(id,command:"' + command + '"'));
    assert.ok(frame.includes('promise.reject("RECORD_' + command.toUpperCase() + '"'));
  }
  assert.match(movie, /guard takes\.current == id, !finishing else \{ return false \}/);
  assert.match(
    movie,
    /guard takes\.end\(id\)[\s\S]*result\["recordingID"\] = id[\s\S]*result\["recording"\] = false/,
  );
  for (const source of [movie, direct]) {
    assert.match(source, /"recordingID":id,"recording":true/);
    assert.match(source, /self\.completeRecording\(id,info:info\)/);
  }
});

test('source inspection: only closed, owned resources enter Photos and photo failures preserve siblings', () => {
  const inbox = swift('CaptureInbox');
  assert.match(
    inbox,
    /applicationSupportDirectory[\s\S]*FramePending[\s\S]*isExcludedFromBackup = true/,
  );
  assert.match(inbox, /writing\.insert\(id\)[\s\S]*writing\.remove\(id\)[\s\S]*writing\.contains/);
  assert.match(inbox, /url\.standardizedFileURL ==[\s\S]*isSymbolicLink != true/);
  assert.match(inbox, /performChangesAndWait[\s\S]*shouldMoveFile = true[\s\S]*addResource/);
  assert.doesNotMatch(inbox.split('performChangesAndWait')[1], /removeItem/);
  for (const source of [movie, photo, swift('Direct')]) {
    assert.match(source, /CaptureInbox\(video:/);
    assert.doesNotMatch(source, /temporaryDirectory/);
  }
  const companion = photo.split('if grade.options["keep"]')[1];
  assert.match(companion, /data\.write[\s\S]*info\[info\["file"\] == nil \? "file" : "original"\]/);
  assert.doesNotMatch(companion, /removeItem/);
});

test('both delegates admit bounded work to one ordered worker without waiting', () => {
  assert.match(session, /video\.setSampleBufferDelegate\(self,\s*queue:samples\)/);
  assert.match(movie, /audio\.setSampleBufferDelegate\(self,\s*queue:samples\)/);
  const callback = frame.split('func captureOutput(')[1];
  assert.doesNotMatch(callback, /\.sync\b|\.render\(|\.wait\((?!timeout:\s*\.now\(\))/);
  for (const stream of ['audioSlots', 'videoSlots']) {
    const admitted = callback.split(stream + '.wait(timeout:.now())')[1];
    assert.match(admitted, /media\.async/);
    assert.ok(admitted.indexOf(stream + '.signal()') > admitted.indexOf('media.async'));
  }
  assert.match(callback, /let pts = sample\.presentationTimeStamp/);
  assert.match(callback, /feed\.recording\?\.appendVideo\(.*time:pts,/);
  assert.match(callback, /take\.appendAudio\(sample\)/);
  assert.match(
    movie,
    /let time = sample\.presentationTimeStamp[\s\S]*time \+ sample\.duration <= first/,
  );
});

test('Metal submission stays off the UI and capture queues and reuses the grading resources', () => {
  assert.doesNotMatch(frame, /nextDrawable\(|makeCommandBuffer\(|\.render\(|\.present\(/);
  assert.match(
    frame,
    /media\.async[\s\S]*renderer\.offer\(PreviewFrame\(source:rendered \?\? input/,
  );
  assert.doesNotMatch(
    preview,
    /import UIKit|\bUIView\b|\.sync\b|waitUntil|makeCommandQueue\(|CIContext\(/,
  );
  assert.match(preview, /context = grade\.context\s*gpu = grade\.gpu/);
  const draw = preview.split('private func draw()')[1];
  assert.match(draw, /dispatchPrecondition\(condition:\.onQueue\(render\)\)/);
  assert.match(
    draw,
    /nextDrawable\(\)[\s\S]*context\.render[\s\S]*command\.present[\s\S]*command\.commit/,
  );
  assert.match(draw, /AVMakeRect\(aspectRatio:image\.extent\.size/);
  assert.match(draw, /colorSpace:Grade\.space/);
});

test('preview replaces pending work, takes the newest image after acquisition and bounds GPU work', () => {
  assert.match(preview, /pending = frame\s*scheduleLocked\(\)/);
  assert.equal(preview.match(/render\.async/g)?.length, 1);
  assert.match(preview, /!scheduled, inFlight < 2[\s\S]*scheduled = true\s*render\.async/);
  assert.match(preview, /nextDrawable\(\)[\s\S]*guard layer === target[\s\S]*return pending/);
  assert.match(preview, /defer \{\s*lock\.withLock \{\s*scheduled = false\s*scheduleLocked\(\)/);
  assert.match(
    preview,
    /inFlight \+= 1[\s\S]*addCompletedHandler[\s\S]*withExtendedLifetime\(image\)[\s\S]*inFlight -= 1\s*scheduleLocked\(\)/,
  );
});

test('preview transitions invalidate old images and publish configured layers on main', () => {
  assert.match(frame, /pauseDelivery\([\s\S]*updatePreview\(nil\)/);
  assert.match(frame, /PreviewState\(layout:.*orientation:orientation, recording:recording != nil/);
  assert.match(frame, /renderer\.reset\(to:epoch\)\s*DispatchQueue\.main\.async/);
  assert.match(frame, /willResignActiveNotification[\s\S]*suspendPreview\(\)/);
  assert.match(frame, /didMoveToWindow\(\)[\s\S]*suspendPreview\(\)/);
  assert.match(
    frame,
    /removeFromSuperlayer\(\)[\s\S]*target\.drawableSize = drawableSize[\s\S]*renderer\.attach/,
  );
  assert.match(preview, /guard epoch == frame\.epoch[\s\S]*pending = frame/);
  assert.match(preview, /context\.render[\s\S]*guard layer === target[\s\S]*command\.present/);
});

test('preview adapts only after frame selection, leaving full-size exports and recording PTS intact', () => {
  assert.match(frame, /activeFormat\.videoSupportedFrameRateRanges/);
  assert.match(frame, /maximumFramesPerSecond/);
  assert.match(frame, /activeVideoMinFrameDuration\.seconds/);
  assert.doesNotMatch(frame + preview + pacing, /active(Video(Min|Max)FrameDuration|Format)\s*=/);
  assert.match(frame, /feed\.recording != nil \|\| show/);
  assert.match(
    frame,
    /let input = CIImage\(cvPixelBuffer:buffer\)\s*let rendered = feed\.recording\?\.appendVideo\(input,grade:grade,time:pts/,
  );
  assert.match(
    movie,
    /render\(grade\.apply\(input\),to:buffer,bounds:movie.bounds,colorSpace:Movie.space\)/,
  );
  assert.match(photo, /grade\.apply\(source\)/);
  assert.match(
    preview,
    /return pending[\s\S]*fit\.width \/ image\.extent\.width \* frame\.quality[\s\S]*highQualityDownsample:true[\s\S]*grade\?\.apply\(base, previewScale:ratio\) \?\? base/,
  );
  assert.doesNotMatch(movie + photo, /previewScale|previewEpoch|pacing\./);
});

test('thumbnail jobs are visibility checked, load limited and held through completion', () => {
  assert.match(thumbnails, /view\.isHidden[\s\S]*view\.alpha[\s\S]*view\.clipsToBounds/);
  assert.match(thumbnails, /scroll\.isDragging[\s\S]*scroll\.isDecelerating/);
  assert.match(thumbnails, /defer \{ rendering = false; completion\(\) \}/);
  assert.match(
    frame,
    /feed\.recording == nil && !feed\.capturing &&\s*!hot && !pacing\.underPressure/,
  );
  assert.match(frame, /Thumbnail\.update\([^\n]*\) \{\s*thumbnailSlot\.signal\(\)/);
});

test('presentation, capture drop and GPU diagnostics compile out of release paths', () => {
  const diagnosticSource = [frame, preview, swift('PreviewDiagnostics')].join('\n');
  const release = diagnosticSource.replace(/#if DEBUG[\s\S]*?#endif/g, '');
  for (const token of [
    'addPresentedHandler',
    'presentedTime',
    'diagnostics.dropped',
    'gpuStartTime',
    'gpuEndTime',
    'PreviewDiagnostics',
    'RenderCounters',
    'print(',
  ]) {
    assert.ok(diagnosticSource.includes(token));
    assert.ok(!release.includes(token), token);
  }
});

test('Swift scheduler exercises source rates, jitter, thermal and overload recovery', (t) => {
  const checks = readFileSync('tests/PreviewPacingChecks.swift', 'utf8');
  const result = spawnSync('swift', ['-'], { input: pacing + '\n' + checks, encoding: 'utf8' });
  if (result.error?.code === 'ENOENT') return t.skip('Swift interpreter unavailable');
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

test('an old take cannot stop a later one and finish follows the delivery cutoff', () => {
  const stop = movie.split('func stopMovie(')[1].split('func detachAudio(')[0];
  assert.match(stop, /guard recording === take, let id = takes.current else/);
  assert.match(
    stop,
    /recording = nil[\s\S]*publishFeed\(\)[\s\S]*samples\.async[\s\S]*media\.async[\s\S]*take\.finish/,
  );
  assert.match(frame, /samples\.async \{ self\.feed = snapshot \}/);
  assert.match(
    session,
    /if let take = recording \{ stopMovie\(take,reason:reason\) \}\s*stopDirect\(\)/,
  );
});

test('session eligibility and a single serialized start guard all recovery paths', () => {
  const all = frame + session + movie + swift('Direct') + swift('Manual');
  assert.equal(all.match(/session\.startRunning\(\)/g)?.length, 1);
  assert.equal(all.match(/session\.stopRunning\(\)/g)?.length, 1);
  assert.match(policy, /mounted && foreground && requested && !cameraID\.isEmpty/);
  assert.match(
    session,
    /guard currentRequest, lifecycle\.request\.enabled[\s\S]*authorizationStatus\(for:\.video\)[\s\S]*if !session\.isRunning[\s\S]*session\.startRunning/,
  );
  assert.match(
    session,
    /queue\.asyncAfter[\s\S]*\[weak self\][\s\S]*self\.currentRequest, self\.lifecycle\.claim\(retry\.ticket\)/,
  );
  assert.doesNotMatch(session, /\.sync\b|\.wait\(|toggleMovie\(|toggleDirect\(|startRecording\(/);
  assert.match(frame, /deinit \{\s*NotificationCenter\.default\.removeObserver\(self\)/);
  assert.match(frame, /willResignActiveNotification[\s\S]*didBecomeActiveNotification/);
  assert.match(frame, /didMoveToWindow\(\)[\s\S]*mounted = window != nil/);
});

test('interruption recovery preserves the graph when possible and waits for finalization', () => {
  assert.match(frame, /AVCaptureSession\.interruptionEndedNotification/);
  assert.match(
    session,
    /case AVCaptureSession\.interruptionEndedNotification:[\s\S]*\.interrupted \{ self\.reconcileSession/,
  );
  assert.match(session, /mediaServicesWereReset\.rawValue \{ self\.rebuild = true/);
  assert.match(session, /systemPressureState\.level == \.shutdown/);
  assert.match(session, /finishing:finishing \|\| capturing/);
  assert.match(session, /try applyFormat\(selectedFormat,to:d\)[\s\S]*restoreControls\(device\)/);
  assert.match(swift('Direct'), /self\.completeRecording\(id,info:info\)/);
  for (const source of [movie, photo]) {
    assert.match(source, /resumeAfterCapture\(\)/);
  }
  assert.doesNotMatch(
    (session + policy).replace(/#if DEBUG[\s\S]*?#endif/g, ''),
    /print\(|recoveryStart/,
  );
});

test('Swift session policy covers lifecycle gates, duplicate starts, stale retries and exhaustion', (t) => {
  const checks = readFileSync('tests/SessionChecks.swift', 'utf8');
  const result = spawnSync('swift', ['-'], { input: policy + '\n' + checks, encoding: 'utf8' });
  if (result.error?.code === 'ENOENT') return t.skip('Swift interpreter unavailable');
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

test('dual SDR checks paired readiness before rendering and uses one source timeline', () => {
  assert.match(
    movie,
    /movie\.ready\(video:video\)[\s\S]*clean\?\.ready\(video:video\)[\s\S]*mainReady && cleanReady/,
  );
  const video = movie.split('func appendVideo(')[1].split('func finish(')[0];
  assert.match(
    video,
    /ready\(video:true\)[\s\S]*movie\.begin\(time\)\s*clean\?\.begin\(time\)[\s\S]*movie\.surface\(\)[\s\S]*context\.render/,
  );
  assert.match(video, /var original = buffer\s*if let clean, processed[\s\S]*clean\.surface\(\)/);
  assert.match(
    video,
    /movie\.append\(buffer,time:time,duration:step\)\s*try clean\?\.append\(original,time:time,duration:step\)/,
  );
  assert.match(movie, /pending\.count == 16[\s\S]*pending\.removeFirst\(\)/);
  assert.match(
    movie,
    /guard time < end[\s\S]*ready\(video:false\)[\s\S]*try movie\.appendAudio\(sample\)\s*try clean\?\.appendAudio\(sample\)/,
  );
  assert.match(movie, /guard audio\.append\(sample\) else \{ throw/);
  assert.match(movie, /endSession\(atSourceTime:end\)/);
  assert.match(movie, /kCVPixelBufferPoolAllocationThresholdKey/);
  assert.doesNotMatch(movie, /waitUntilCompleted|\.sync\b|CMSampleBufferCreateCopy/);
});

test('recording pressure limits preview, while capture and writer diagnostics stay aggregated', () => {
  assert.match(
    frame,
    /hot = .*limited[\s\S]*pacing\.select[\s\S]*feed\.recording != nil \|\| show/,
  );
  assert.match(frame, /didDrop sample:[\s\S]*rejected\(take,video:true\)/);
  assert.match(frame, /source:rendered \?\? input, grade:rendered == nil \? grade : nil/);
  const release = (movie + swift('RecordingPolicy') + swift('Direct')).replace(
    /#if DEBUG[\s\S]*?#endif/g,
    '',
  );
  assert.doesNotMatch(release, /print\(|writerErrors|allocationFailures|stalls|gaps \+=/);
  assert.match(
    movie,
    /videoDrops=.*audioDrops=[\s\S]*readinessStalls=.*gaps=.*poolFailures=.*errors=/,
  );
});

test('interrupted takes preserve completed outputs and guard native completion by file identity', () => {
  const direct = swift('Direct');
  assert.match(
    frame,
    /wasInterruptedNotification[\s\S]*interruptionNotification[\s\S]*didEnterBackgroundNotification/,
  );
  assert.match(movie, /guard writer\.status != \.completed else[\s\S]*removeItem/);
  assert.match(movie, /movie\.finish[\s\S]*clean\.finish[\s\S]*self\.report\(result,original/);
  assert.match(movie, /info\[info\["file"\] == nil \? "file" : "original"\] = path/);
  assert.match(
    direct,
    /didFinishRecordingTo[\s\S]*directURL\?\.lastPathComponent == fileURL\.lastPathComponent[\s\S]*directFiles = nil/,
  );
  assert.match(
    direct,
    /AVErrorRecordingSuccessfullyFinishedKey[\s\S]*info\["file"\].*[\s\S]*else \{\s*try\? FileManager\.default\.removeItem/,
  );
});

test('Swift recording policy rejects clock resets and distinguishes bursts from sustained pressure', (t) => {
  const checks = readFileSync('tests/RecordingChecks.swift', 'utf8');
  const result = spawnSync('swift', ['-D', 'DEBUG', '-'], {
    input: swift('RecordingPolicy') + '\n' + checks,
    encoding: 'utf8',
  });
  if (result.error?.code === 'ENOENT') return t.skip('Swift interpreter unavailable');
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

test('a single identified photo exports the shutter snapshot independently of live settings', () => {
  assert.match(swift('Grade'), /struct Grade \{/);
  assert.match(photo, /!self\.capturing/);
  assert.match(
    photo,
    /PhotoRequest\(id:settings\.uniqueID, grade:self\.grade\.forCapture\(mix:mix\), orientation:self\.orientation,\s*mirrored:connection\.isVideoMirroringSupported && connection\.isVideoMirrored\)/,
  );
  assert.match(photo, /request\.id == settings\.uniqueID/);
  assert.match(
    photo,
    /photoQueue\.async \{ \[id = request\.id, grade = request\.grade\] in\s*let info = exportPhoto/,
  );
  const worker = photo.split('private func exportPhoto(')[1];
  assert.doesNotMatch(worker, /\bself\.|\.sync\b/);
  assert.match(
    worker,
    /fileDataRepresentation\(\)[\s\S]*applyOrientationProperty:true[\s\S]*grade\.apply\(source\)/,
  );
  assert.match(worker, /grade\.context\.writeJPEGRepresentation/);
  assert.match(worker, /grade\.options\["keep"\][\s\S]*data\.write/);
  assert.doesNotMatch(
    frame,
    /fileDataRepresentation|writeJPEGRepresentation|settingsAtCapture|cubeAtCapture/,
  );
});
