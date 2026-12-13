export function getStudentEmailAddress(name: string): string | null {
  const fullName = name.trim();
  const caMarker = /(?:^|\s)-\s*CA(?=\s|$)/i.exec(fullName);
  let surname: string;
  let firstNames: string;

  if (caMarker) {
    surname = fullName.slice(0, caMarker.index).trim();
    firstNames = fullName.slice(caMarker.index + caMarker[0].length).trim();
  } else {
    const firstSpace = fullName.search(/\s/);
    if (firstSpace < 1) {
      return null;
    }

    surname = fullName.slice(0, firstSpace);
    firstNames = fullName.slice(firstSpace).trim();
  }

  const normalizeEmailPart = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('fr-FR')
      .replace(/[^a-z0-9]/g, '');
  const normalizedSurname = normalizeEmailPart(surname);
  const normalizedFirstNames = normalizeEmailPart(firstNames);

  if (!normalizedSurname || !normalizedFirstNames) {
    return null;
  }

  return `${normalizedFirstNames}.${normalizedSurname}@etu.unilim.fr`;
}
