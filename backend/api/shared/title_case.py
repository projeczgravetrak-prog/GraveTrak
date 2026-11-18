"""Conservative capitalization for human names and addresses, never identifiers."""
import re
import unicodedata


ACRONYMS = frozenset(('CPDO', 'CMO', 'LGU', 'NCR', 'NBI', 'PSA', 'DSWD', 'DILG',
                      'DOH', 'DOLE', 'SSS', 'GSIS', 'BIR', 'TIN', 'OFW', 'PO', 'PH', 'USA', 'UK'))
NAME_ACRONYMS = ACRONYMS - {'TIN', 'PO', 'PH', 'USA', 'UK'}
PARTICLES = frozenset(('de', 'del', 'dela', 'la', 'las', 'los', 'da', 'das', 'do', 'dos', 'van', 'von', 'der', 'den'))
ROMAN_SUFFIXES = frozenset(('II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'))


def replace_words(token, normalize):
    # Include combining marks so decomposed ñ/é are not split into two words.
    result = []
    cursor = 0
    while cursor < len(token):
        if not token[cursor].isalpha():
            result.append(token[cursor])
            cursor += 1
            continue
        end = cursor + 1
        while end < len(token):
            char = token[end]
            if char.isalpha() or unicodedata.category(char).startswith('M'):
                end += 1
            elif char in "'’" and end + 1 < len(token) and token[end + 1].isalpha():
                end += 1
            else:
                break
        result.append(normalize(token[cursor:end]))
        cursor = end
    return ''.join(result)

# These fields contain human-readable text, not map aliases or relational keys.
# Keep this explicit: adding a model/field needs a deliberate review.
MODEL_TITLE_CASE_FIELDS = {
    'auth.User': {'first_name': 'name', 'last_name': 'name'},
    'api.Grave': {'name': 'name'},
    'api.ColumbariumSlot': {'name': 'name'},
    'api.Application': {'name': 'name', 'applicant': 'name'},
    'api.BurialApplication': {
        'deceased_name': 'name', 'applicant_name': 'name',
        'place_of_birth': 'text', 'applicant_address': 'text', 'client_address': 'text',
        'funeral_home': 'text', 'client_civil_status': 'text',
        'client_educational_attainment': 'text', 'client_occupation': 'text',
    },
    'api.FamilyCompositionMember': {
        'name': 'name', 'civil_status': 'text', 'educational_attainment': 'text',
        'occupation': 'text', 'relationship': 'text',
    },
}


def title_case(value, kind='name'):
    """Keep spacing, deliberate mixed case, initials, acronyms and numeric codes.

    Uniform lowercase/uppercase words become title case. Existing McDonald and
    de la Cruz spellings remain editable; casing is not proof of legal spelling.
    """
    if not isinstance(value, str) or not value:
        return value
    preserve_particles = kind == 'name' and value != value.lower() and value != value.upper()
    chunks = list(re.finditer(r'\S+', value))
    last_start = chunks[-1].start() if chunks else -1

    def chunk(match):
        token = match.group()
        # House/lot codes, links and accidental email text are opaque.
        if any(char.isdigit() for char in token) or '@' in token or '_' in token or '://' in token:
            return token

        def word(raw):
            upper = raw.upper()
            if upper in (ACRONYMS if kind == 'text' else NAME_ACRONYMS):
                return upper
            if kind != 'text' and match.start() == last_start and upper in ROMAN_SUFFIXES and (len(chunks) > 1 or kind == 'suffix' or raw == upper):
                return upper
            if preserve_particles and raw in PARTICLES:
                return raw
            pieces = re.split("(['’])", raw)
            for index in range(0, len(pieces), 2):
                piece = pieces[index]
                if not piece:
                    continue
                # Preserve explicitly entered internal capitals (McDonald, DeLeon).
                if piece[0].isupper() and piece != piece.upper() and any(c.isupper() for c in piece[1:]):
                    continue
                converted = piece[:1].upper() + piece[1:].lower()
                # Avoid Unicode case mappings that expand or change field length.
                if len(converted) == len(piece):
                    pieces[index] = converted
            return ''.join(pieces)

        return replace_words(token, word)

    return re.sub(r'\S+', chunk, value)
