ALTER TABLE public.emission_processes
  ADD COLUMN IF NOT EXISTS tdmax_channel_id text;

ALTER TABLE public.emission_processes
  DROP CONSTRAINT IF EXISTS emission_processes_tdmax_channel_id_check;

ALTER TABLE public.emission_processes
  ADD CONSTRAINT emission_processes_tdmax_channel_id_check
  CHECK (tdmax_channel_id IS NULL OR tdmax_channel_id IN (
    '641cba02e4b068d89b2344e3',
    '66608d188f0839b8a740cfe9',
    '617c2f66e4b045a692106126'
  ));