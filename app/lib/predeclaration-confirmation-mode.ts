export function isEarlyPredeclarationConfirmationEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (
    env.NODE_ENV !== 'production' &&
    env.ALLOW_EARLY_PREDECLARATION_CONFIRMATION !== 'false' &&
    (env.NODE_ENV === 'development' ||
      env.ALLOW_EARLY_PREDECLARATION_CONFIRMATION === 'true')
  );
}
