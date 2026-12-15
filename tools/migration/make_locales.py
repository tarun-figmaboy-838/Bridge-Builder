import json, collections
out = collections.OrderedDict()
def add(k, v, src):
    if k in out and out[k] != v: raise SystemExit(f'conflict {k}: {out[k]!r} vs {v!r} ({src})')
    out[k] = v
# Site / shell first
for k, v in [
    ('pageTitle', 'Bridge Builder: Triangles'),
    ('ariaStage', 'Bridge Builder game stage'),
    ('loadingLabel', 'Loading the construction site'),
    ('loadingText', 'Loading the construction site'),
    ('loaderName', 'Bridge Builder'),
    ('loaderSub', 'Triangles'),
    ('loadFailed', 'Something went wrong while loading the game. Please reload the page.'),
    ('noScript', 'Please enable JavaScript to play.'),
    ('ariaMute', 'Mute sound'),
    ('ariaUnmute', 'Unmute sound'),
    ('rotateHint', 'Turn your device sideways to play.'),
    ('btnPlay', 'Play'),
    ('btnSkip', 'Skip'),
]: add(k, v, 'manual')
game = json.load(open('copy-walk.json'))['map']
levels = json.load(open('levels-walk.json'))['map']
lesson = json.load(open('lesson-walk.json'))['map']
for k, v in game.items(): add(k, v, 'copy')
for k, v in levels.items(): add(k, v, 'levels')
for k, v in [
    ('completeCheer', 'BRIDGE BUILT! Great work, Engineer!'),
    ('btnReplayHint', 'Play the six building tasks again'),
    ('btnRestart', 'Start over'),
    ('btnRestartHint', 'Start again from the beginning, with the lesson'),
    ('wordSides', 'sides'),
    ('wordAngles', 'angles'),
    ('frameDescribe', 'Frame {number}: {property} {first}, {second} and {third}'),
    ('taskProgress', 'Task {current} of {total}'),
    ('unitCm', '{value} cm'),
    ('unitM', '{value} m'),
    ('unitDeg', '{value}°'),
]: add(k, v, 'manual-game')
lesson['btnSkipIntro'] = 'Skip intro'   # the lesson's huddle said 'Skip'; one Skip Intro action now spans the opening and the huddle
for k, v in lesson.items(): add(k, v, 'lesson')
names = {'Scalene': 'tagScalene', 'Isosceles': 'tagIsosceles', 'Equilateral': 'tagEquilateral',
         'Acute': 'recapNameAcute', 'Right': 'recapNameRight', 'Obtuse': 'recapNameObtuse'}
for n, nameKey in names.items():
    add(f'recapLine{n}', f"{out[nameKey]}. {out['recapRule' + n]}", 'recap')
for k, v in [
    ('btnRetry', 'Try again'),
    ('lessonRetryTitle', 'Oops! This step got stuck.'),
    ('lessonRetryText', 'Your work so far is saved. Tap Try again to play this step again.'),
    ('cueThisVertex', 'this vertex'), ('cueSameLength', 'same length'), ('cueSquareCorner', 'square corner'), ('cueWider', 'wider'),
    ('l01CueTriangle', 'triangle'), ('l02CueThree', '3'), ('l03CueExplore', "Let's explore"), ('l04CueMeasure', 'measure'),
    ('t01FocusSides', 'sides'), ('t01CueAngles', 'angles'), ('l11CueMeasure', 'measure'), ('l13CueCompare', 'All three angles'),
    ('recapCueClassified', 'classified'), ('recapCueBoth', 'both'),
    ('summaryFocusFrames', 'triangle frames'), ('summaryCueBuild', 'build'),
    ('ariaTriangleCard', 'Triangle {id}'),
    ('ariaTray', '{label} tray'),
    ('ariaWorkshop', 'The Triangle Workshop'),
    # Review / developer tools (shown only with ?debug=1 or ?dev=1)
    ('devTag', 'DEV'), ('reviewTag', 'REVIEW'),
    ('devPanel', 'Developer tools'), ('devSkipToEnd', 'Skip to end ⏭'),
    ('devPrevTask', 'Previous task'), ('devNextTask', 'Next task'), ('devJumpTo', 'Jump to'),
    ('devTaskOption', 'Task {number}: {kind}'),
    ('devScreenTitle', 'Title'), ('devScreenIntro', 'Opening'), ('devScreenLesson', 'Lesson'),
    ('devScreenHowToPlay', 'How to play'), ('devScreenGameplay', 'Building tasks'), ('devScreenComplete', 'Bridge built'),
    ('devBack', '◀ Back'), ('devNext', 'Next ▶'), ('ariaBack', 'Back'), ('ariaNext', 'Next'),
    ('devJumpScreen', 'Jump to a screen'),
    ('devReviewNote', 'Review mode: progress here is never saved as finished.'),
]: add(k, v, 'manual-lesson')
data = collections.OrderedDict([('defaultLanguage', 'en'), ('supportedLanguages', ['en']), ('en', out)])
json.dump(data, open('../../locales/locales.json', 'w'), ensure_ascii=False, indent=2)
print(len(out), 'keys')
