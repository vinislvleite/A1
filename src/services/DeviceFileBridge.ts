export interface DevicePickedDocument {
  name: string;
  uri: string;
  content: string;
}

export class DeviceFileBridge {
  public static async writeTextToDocumentDir(
    filename: string,
    content: string
  ): Promise<string> {
    try {
      const fsMod = require('expo-file-system') as {
        File: new (...uris: unknown[]) => {
          uri: string;
          create: (opts?: { overwrite?: boolean }) => void;
          write: (data: string) => void;
        };
        Paths: { document: unknown };
      };
      if (fsMod?.File && fsMod?.Paths?.document) {
        const file = new fsMod.File(fsMod.Paths.document, filename);
        file.create({ overwrite: true });
        file.write(content);
        return file.uri;
      }
    } catch {
      return `internal://documents/${filename}`;
    }
    return `internal://documents/${filename}`;
  }

  public static async shareFileUri(
    uri: string,
    options?: { mimeType?: string; dialogTitle?: string }
  ): Promise<boolean> {
    try {
      const sharingMod = require('expo-sharing') as {
        isAvailableAsync: () => Promise<boolean>;
        shareAsync: (u: string, opts?: { mimeType?: string; dialogTitle?: string }) => Promise<void>;
      };
      if (sharingMod?.isAvailableAsync && (await sharingMod.isAvailableAsync())) {
        await sharingMod.shareAsync(uri, options);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  public static async pickAndReadTextDocument(
    mimeTypes: string[] = ['text/csv', 'text/plain', 'application/octet-stream', '*/*']
  ): Promise<DevicePickedDocument | null> {
    const pickerMod = require('expo-document-picker') as {
      getDocumentAsync: (opts?: {
        type?: string | string[];
        copyToCacheDirectory?: boolean;
      }) => Promise<{
        canceled: boolean;
        assets?: { name: string; uri: string }[];
      }>;
    };

    const result = await pickerMod.getDocumentAsync({
      type: mimeTypes,
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    const fsMod = require('expo-file-system') as {
      File: new (...uris: unknown[]) => {
        text: () => Promise<string>;
      };
    };

    const file = new fsMod.File(asset.uri);
    const content = await file.text();
    return {
      name: asset.name,
      uri: asset.uri,
      content,
    };
  }
}
