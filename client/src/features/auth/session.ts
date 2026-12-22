const key = 'krikbuzz.session';

export const session = {
  read: () => sessionStorage.getItem(key),
  save: (token: string) => sessionStorage.setItem(key, token),
  clear: () => sessionStorage.removeItem(key),
};
