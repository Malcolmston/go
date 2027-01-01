// Public services. Go import paths always remain goported.com/<module>.
export const GO_GIT = 'https://git.goported.com';
export const GO_PROXY = 'https://repository.goported.com';
export const GO_API = 'https://api.goported.com';
export const GO_MCP = 'https://mcp.goported.com';
export const GO_REPOSITORY = '/repository';

export const gitPage = (id: string, file?: string) => '/git#repo-' + encodeURIComponent(id) +
  (file ? '?view=file&path=' + encodeURIComponent(file) : '');
export const gitSource = (id: string) => GO_GIT + '/repo/' + encodeURIComponent(id);
export const repositoryPage = (id: string) => GO_REPOSITORY + '#module-' + encodeURIComponent(id);
