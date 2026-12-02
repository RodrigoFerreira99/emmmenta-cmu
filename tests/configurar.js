// Preparação comum a todos os testes (package.json → jest.setupFiles).
//
// O microfone (expo-audio) só existe no telemóvel. Aqui é trocado por um gravador a fingir: começa e acaba quando
// a app pede, e a gravação é sempre o ficheiro "file:///gravacao.m4a". Um teste pode recusar a permissão com
//   require('expo-audio').__simular.permitido = false;
jest.mock('expo-audio', () => {
  const { useSyncExternalStore } = require('react');
  const ouvintes = new Set();
  const simular = { permitido: true, aGravar: false };
  const avisar = () => ouvintes.forEach((ouvinte) => ouvinte());
  const gravador = {
    uri: null,
    prepareToRecordAsync: jest.fn(async () => {}),
    record: jest.fn(() => {
      simular.aGravar = true;
      avisar();
    }),
    stop: jest.fn(async () => {
      simular.aGravar = false;
      gravador.uri = 'file:///gravacao.m4a';
      avisar();
    }),
  };
  let estado = { isRecording: false, durationMillis: 0 };
  return {
    __simular: simular,
    RecordingPresets: { HIGH_QUALITY: {} },
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: simular.permitido })),
    setAudioModeAsync: jest.fn(async () => {}),
    useAudioRecorder: () => gravador,
    useAudioRecorderState: () =>
      useSyncExternalStore(
        (ouvinte) => {
          ouvintes.add(ouvinte);
          return () => ouvintes.delete(ouvinte);
        },
        () => {
          if (estado.isRecording !== simular.aGravar) estado = { isRecording: simular.aGravar, durationMillis: 0 };
          return estado;
        }
      ),
  };
});
