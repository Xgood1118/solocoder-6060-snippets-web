// [SNIPPET_REGISTRY disabled]

import * as fs from "fs";
import * as path from "path";

const RE_SNIPPETS_SEPARATION = /\[SNIPPETS_SEPARATION\s+enabled\]/;

const RE_SNIPPETS_SUFFIX = /\[SNIPPETS_SUFFIX\s+([A-Za-z0-9_]+)\]/;

const RE_START_SNIPPET = /\[START\s+([A-Za-z_]+)\s*\]/;
const RE_END_SNIPPET = /\[END\s+([A-Za-z_]+)\s*\]/;

const RE_REQUIRE = /const\s+\{(.+?)\}\s*=\s*require\((.+?)\)/;

const RE_REF_DOCS = /https:\/\/firebase\.google\.com\/docs\/reference\/js\/(.*)/;

const REF_DOCS_MAPPINGS: { [key: string]: string } = {
  "v8/firebase.User": "auth.user",
  "v8/firebase.auth.Auth": "auth.auth",
  "v8/firebase.auth.GoogleAuthProvider": "auth.googleauthprovider",
  "v8/firebase.auth.FacebookAuthProvider": "auth.facebookauthprovider",
  "v8/firebase.auth.EmailAuthProvider": "auth.emailauthprovider",
  "v8/firebase.auth.TwitterAuthProvider": "auth.twitterauthprovider",
  "v8/firebase.auth.GithubAuthProvider": "auth.githubauthprovider",
  "v8/firebase.auth.OAuthProvider": "auth.oauthprovider",
  "v8/firebase.auth.SAMLAuthProvider": "auth.samlauthprovider",
  "v8/firebase.auth.PhoneAuthProvider": "auth.phoneauthprovider",
  "v8/firebase.auth.OAuthCredential": "auth.oauthcredential",
  "v8/firebase.auth.PhoneMultiFactorGenerator": "auth.phonemultifactorgenerator",
  "v8/firebase.auth.RecaptchaVerifier": "auth.recaptchaverifier",
  "v8/firebase.auth.MultiFactorUser": "auth.multifactoruser",
  "v8/firebase.app.App": "app.app",
  "v8/firebase.database.Database": "database.database",
  "v8/firebase.database.Reference": "database.reference",
  "v8/firebase.database.Query": "database.query",
  "v8/firebase.database.DataSnapshot": "database.datasnapshot",
  "v8/firebase.database.ServerValue": "database.servervalue",
  "v8/firebase.database.OnDisconnect": "database.ondisconnect",
  "v8/firebase.firestore.Firestore": "firestore.firestore",
  "v8/firebase.firestore.CollectionReference": "firestore.collectionreference",
  "v8/firebase.firestore.DocumentReference": "firestore.documentreference",
  "v8/firebase.firestore.DocumentSnapshot": "firestore.documentsnapshot",
  "v8/firebase.firestore.Query": "firestore.query",
  "v8/firebase.firestore.QuerySnapshot": "firestore.querysnapshot",
  "v8/firebase.firestore.FieldValue": "firestore.fieldvalue",
  "v8/firebase.firestore.Timestamp": "firestore.timestamp",
  "v8/firebase.firestore.GeoPoint": "firestore.geopoint",
  "v8/firebase.firestore.GetOptions": "firestore.getoptions",
  "v8/firebase.firestore.SetOptions": "firestore.setoptions",
  "v8/firebase.firestore.WriteBatch": "firestore.writebatch",
  "v8/firebase.firestore.Transaction": "firestore.transaction",
  "v8/firebase.firestore.FieldPath": "firestore.fieldpath",
  "v8/firebase.functions.Functions": "functions.functions",
  "v8/firebase.functions.HttpsCallableResult": "functions.httpscallableresult",
  "v8/firebase.messaging.Messaging": "messaging.messaging",
  "v8/firebase.storage.Storage": "storage.storage",
  "v8/firebase.storage.Reference": "storage.reference",
  "v8/firebase.storage.UploadTask": "storage.uploadtask",
  "v8/firebase.storage.UploadTaskSnapshot": "storage.uploadtasksnapshot",
  "v8/firebase.storage.TaskState": "storage.taskstate",
  "v8/firebase.storage.TaskEvent": "storage.taskevent",
  "v8/firebase.analytics.Analytics": "analytics.analytics",
  "v8/firebase.remoteConfig.RemoteConfig": "remoteconfig.remoteconfig",
  "v8/firebase.performance.Performance": "perf.performance",
  "v8/firebase.appCheck.AppCheck": "appcheck.appcheck",
  "v8/firebase.installations.Installations": "installations.installations",
};

const RE_NAMESPACE_IMPORT_DEFAULT = /import\s+(\w+)\s+from\s+['"]firebase\/([\w/]+)['"]/;

const RE_NAMESPACE_IMPORT_ALIASED = /import\s+\*\s+as\s+(\w+)\s+from\s+['"]firebase\/([\w/]+)['"]/;

const RE_NAMESPACE_IMPORT_SIDE_EFFECT = /import\s+['"]firebase\/([\w/]+)['"]/;

const RE_ES_MODULE_IMPORT = /import\s+(?:(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)\s+from\s+)?['"]([^'"]+)['"]/;

const RE_COMMONJS_REQUIRE = /require\(\s*['"]([^'"]+)['"]\s*\)/;

type SnippetsConfig = {
  enabled: boolean;
  suffix: string;
  map: Record<string, string[]>;
};

type SnippetIndexEntry = {
  id: string;
  sourceFile: string;
  product: string;
  suffix: string;
  share_to?: string[];
  deps: string[];
  experimental?: boolean;
};

type RenameMapping = {
  originalName: string;
  newName: string;
  sourceFile: string;
  moduleName: string;
};

type SnippetManifest = {
  snippets: SnippetIndexEntry[];
  experimental_snippets: string[];
  rename_mappings: RenameMapping[];
};

const DEFAULT_SUFFIX = "_modular";

function isBlank(line: string) {
  return line.trim().length === 0;
}

function replaceRefDocsUrls(lines: string[]) {
  const outputLines = [];
  for (const line of lines) {
    if (line.match(RE_REF_DOCS)) {
      outputLines.push(line.replace(RE_REF_DOCS, (match: string, p1?: string) => {
        return p1 ? `https://firebase.google.com/docs/reference/js/${REF_DOCS_MAPPINGS[p1]}` : match;
      }));
    } else {
      outputLines.push(line);
    }
  }
  return outputLines;
}

function replaceRequireWithImport(lines: string[]) {
  const outputLines = [];
  for (const line of lines) {
    if (line.match(RE_REQUIRE)) {
      outputLines.push(line.replace(RE_REQUIRE, `import {$1} from $2`));
    } else {
      outputLines.push(line);
    }
  }
  return outputLines;
}

function detectNamespaceImports(lines: string[]): {
  namespaces: { varName: string; alias: string | null; module: string }[];
  sideEffectModules: string[];
} {
  const namespaces: { varName: string; alias: string | null; module: string }[] = [];
  const sideEffectModules: string[] = [];

  for (const line of lines) {
    const aliasedMatch = line.match(RE_NAMESPACE_IMPORT_ALIASED);
    if (aliasedMatch) {
      namespaces.push({ varName: aliasedMatch[1], alias: aliasedMatch[1], module: aliasedMatch[2] });
      continue;
    }

    const defaultMatch = line.match(RE_NAMESPACE_IMPORT_DEFAULT);
    if (defaultMatch) {
      namespaces.push({ varName: defaultMatch[1], alias: null, module: defaultMatch[2] });
      continue;
    }

    const sideEffectMatch = line.match(RE_NAMESPACE_IMPORT_SIDE_EFFECT);
    if (sideEffectMatch) {
      sideEffectModules.push(sideEffectMatch[1]);
      continue;
    }
  }

  return { namespaces, sideEffectModules };
}

function replaceNamespaceImports(
  lines: string[],
  namespaces: { varName: string; alias: string | null; module: string }[]
): { lines: string[]; renameMappings: RenameMapping[] } {
  const renameMappings: RenameMapping[] = [];
  const outputLines: string[] = [];

  const firebaseModularExports: Record<string, string[]> = {
    "app": ["initializeApp", "getApp", "getApps", "deleteApp"],
    "auth": ["getAuth", "signInWithEmailAndPassword", "createUserWithEmailAndPassword", "signOut", "onAuthStateChanged", "GoogleAuthProvider", "FacebookAuthProvider", "EmailAuthProvider", "signInWithCredential", "signInWithRedirect", "signInWithPopup", "getRedirectResult", "fetchSignInMethodsForEmail", "linkWithCredential", "reauthenticateWithCredential", "updateProfile", "updateEmail", "updatePassword", "sendEmailVerification", "sendPasswordResetEmail", "deleteUser", "initializeAuth", "browserLocalPersistence", "browserPopupRedirectResolver", "browserSessionPersistence", "indexedDBLocalPersistence", "signInAnonymously", "OAuthProvider", "SAMLAuthProvider", "TwitterAuthProvider", "GithubAuthProvider", "PhoneAuthProvider", "PhoneMultiFactorGenerator", "RecaptchaVerifier", "signInWithPhoneNumber", "multiFactor", "TotpMultiFactorGenerator", "TotpSecret"],
    "database": ["getDatabase", "ref", "set", "push", "update", "remove", "onValue", "onChildAdded", "onChildChanged", "onChildRemoved", "onChildMoved", "off", "get", "child", "runTransaction", "increment", "serverTimestamp", "onDisconnect", "connectDatabaseEmulator"],
    "firestore": ["getFirestore", "collection", "doc", "setDoc", "getDoc", "getDocs", "updateDoc", "deleteDoc", "addDoc", "onSnapshot", "query", "where", "orderBy", "limit", "startAt", "startAfter", "endAt", "endBefore", "connectFirestoreEmulator", "enableIndexedDbPersistence", "disableNetwork", "enableNetwork", "collectionGroup", "writeBatch", "runTransaction", "serverTimestamp", "deleteField", "arrayUnion", "arrayRemove", "increment", "Timestamp", "GeoPoint"],
    "functions": ["getFunctions", "httpsCallable", "connectFunctionsEmulator"],
    "messaging": ["getMessaging", "getToken", "onMessage", "deleteToken"],
    "storage": ["getStorage", "ref", "uploadBytes", "uploadString", "getDownloadURL", "deleteObject", "list", "listAll", "getMetadata", "updateMetadata", "connectStorageEmulator"],
    "analytics": ["getAnalytics", "logEvent", "setUserProperties", "setUserId", "setCurrentScreen"],
    "remoteConfig": ["getRemoteConfig", "fetchConfig", "activate", "getAll", "getValue", "getBoolean", "getNumber", "getString", "setDefaults", "fetchAndActivate"],
    "perf": ["getPerformance", "trace"],
    "appCheck": ["getAppCheck", "getToken", "initializeAppCheck", "ReCaptchaV3Provider", "ReCaptchaEnterpriseProvider", "CustomProvider"],
    "installations": ["getInstallations", "getId", "getToken", "deleteInstallations"],
  };

  const usedImportsInSnippet: Record<string, Set<string>> = {};

  for (const ns of namespaces) {
    const moduleName = ns.module;
    const exports = firebaseModularExports[moduleName];
    if (!exports) continue;

    const usedExports: Set<string> = new Set();
    const namespaceVar = ns.varName;

    const accessPattern = new RegExp(
      `${escapeRegex(namespaceVar)}\\.(\\w+)`,
      "g"
    );

    for (const line of lines) {
      let m;
      const tempPattern = new RegExp(accessPattern.source, "g");
      while ((m = tempPattern.exec(line)) !== null) {
        const accessedName = m[1];
        if (exports.includes(accessedName)) {
          usedExports.add(accessedName);
        }
      }
    }

    if (usedExports.size > 0) {
      usedImportsInSnippet[moduleName] = usedExports;
    }
  }

  for (const line of lines) {
    let replaced = false;

    const aliasedMatch = line.match(RE_NAMESPACE_IMPORT_ALIASED);
    if (aliasedMatch) {
      const originalVarName = aliasedMatch[1];
      const moduleName = aliasedMatch[2];
      const usedExports = usedImportsInSnippet[moduleName];
      if (usedExports && usedExports.size > 0) {
        const importList = Array.from(usedExports).join(", ");
        outputLines.push(`import { ${importList} } from "firebase/${moduleName}";`);
        renameMappings.push({
          originalName: originalVarName,
          newName: originalVarName + "_ns_replaced",
          sourceFile: "",
          moduleName,
        });
        replaced = true;
      }
    }

    if (!replaced) {
      const defaultMatch = line.match(RE_NAMESPACE_IMPORT_DEFAULT);
      if (defaultMatch) {
        const originalVarName = defaultMatch[1];
        const moduleName = defaultMatch[2];
        const usedExports = usedImportsInSnippet[moduleName];
        if (usedExports && usedExports.size > 0) {
          const importList = Array.from(usedExports).join(", ");
          outputLines.push(`import { ${importList} } from "firebase/${moduleName}";`);
          renameMappings.push({
            originalName: originalVarName,
            newName: originalVarName + "_ns_replaced",
            sourceFile: "",
            moduleName,
          });
          replaced = true;
        }
      }
    }

    if (!replaced && !line.match(RE_NAMESPACE_IMPORT_SIDE_EFFECT)) {
      outputLines.push(line);
    }
  }

  return { lines: outputLines, renameMappings };
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function addSuffixToSnippetNames(lines: string[], snippetSuffix: string) {
  const outputLines = [];
  for (const line of lines) {
    if (line.match(RE_START_SNIPPET)) {
      outputLines.push(line.replace(RE_START_SNIPPET, `[START $1${snippetSuffix}]`));
    } else if (line.match(RE_END_SNIPPET)) {
      outputLines.push(
        line.replace(RE_END_SNIPPET, `[END $1${snippetSuffix}]`)
      );
    } else {
      outputLines.push(line);
    }
  }
  return outputLines;
}

function adjustIndentation(lines: string[]) {
  const nonBlankLines = lines.filter((l) => !isBlank(l));
  const indentSizes = nonBlankLines.map((l) => l.length - l.trimLeft().length);
  const minIndent = Math.min(...indentSizes);

  const outputLines = [];
  for (const line of lines) {
    if (isBlank(line)) {
      outputLines.push("");
    } else {
      outputLines.push(line.slice(minIndent));
    }
  }
  return outputLines;
}

function removeFirstLineAfterComments(lines: string[]) {
  const outputLines = [...lines];

  const firstNonComment = outputLines.findIndex(
    (l) => !l.startsWith("//")
  );
  if (firstNonComment >= 0 && isBlank(outputLines[firstNonComment])) {
    outputLines.splice(firstNonComment, 1);
  }

  return outputLines;
}

function scanDependencies(lines: string[]): string[] {
  const deps: Set<string> = new Set();

  for (const line of lines) {
    const esMatch = line.match(RE_ES_MODULE_IMPORT);
    if (esMatch && esMatch[1]) {
      const mod = esMatch[1];
      if (mod.startsWith("firebase/") || mod.startsWith("@firebase/") || mod.startsWith("exp_") || mod.includes("_experimental")) {
        deps.add(mod);
      }
    }

    const cjsMatch = line.match(RE_COMMONJS_REQUIRE);
    if (cjsMatch && cjsMatch[1]) {
      const mod = cjsMatch[1];
      if (mod.startsWith("firebase/") || mod.startsWith("@firebase/") || mod.startsWith("exp_") || mod.includes("_experimental")) {
        deps.add(mod);
      }
    }
  }

  return Array.from(deps).sort();
}

function isExperimental(deps: string[]): boolean {
  return deps.some((dep) => {
    const moduleName = dep.split("/").pop() || "";
    return moduleName.startsWith("exp_") || dep.includes("_experimental");
  });
}

function hasNamespaceImports(lines: string[]): boolean {
  return lines.some((line) =>
    line.match(RE_NAMESPACE_IMPORT_DEFAULT) ||
    line.match(RE_NAMESPACE_IMPORT_ALIASED)
  );
}

function hasModularImports(lines: string[]): boolean {
  return lines.some((line) => {
    if (line.match(RE_NAMESPACE_IMPORT_DEFAULT)) return false;
    if (line.match(RE_NAMESPACE_IMPORT_ALIASED)) return false;
    if (line.match(RE_NAMESPACE_IMPORT_SIDE_EFFECT)) return false;
    const esMatch = line.match(RE_ES_MODULE_IMPORT);
    if (esMatch && esMatch[1] && esMatch[1].startsWith("firebase/")) {
      return line.includes("{");
    }
    const cjsMatch = line.match(RE_REQUIRE);
    return !!cjsMatch;
  });
}

function processSnippet(
  lines: string[],
  sourceFile: string,
  snippetSuffix: string
): string {
  let outputLines = [...lines];

  outputLines = replaceRequireWithImport(outputLines);
  outputLines = addSuffixToSnippetNames(outputLines, snippetSuffix);
  outputLines = adjustIndentation(outputLines);
  outputLines = removeFirstLineAfterComments(outputLines);
  outputLines = replaceRefDocsUrls(outputLines);

  const preambleLines = [
    `// This snippet file was generated by processing the source file:`,
    `// ${sourceFile}`,
    `//`,
    `// To update the snippets in this file, edit the source and then run`,
    `// 'npm run snippets'.`,
    ``,
  ];
  const content = [...preambleLines, ...outputLines].join("\n");
  return content;
}

function processSnippetWithNamespaceReplacement(
  lines: string[],
  sourceFile: string,
  snippetSuffix: string
): { content: string; renameMappings: RenameMapping[] } {
  let outputLines = [...lines];
  let renameMappings: RenameMapping[] = [];

  const { namespaces } = detectNamespaceImports(outputLines);

  if (namespaces.length > 0) {
    const result = replaceNamespaceImports(outputLines, namespaces);
    outputLines = result.lines;
    renameMappings = result.renameMappings;

    for (const rm of renameMappings) {
      rm.sourceFile = sourceFile;
    }
  }

  outputLines = replaceRequireWithImport(outputLines);
  outputLines = addSuffixToSnippetNames(outputLines, snippetSuffix);
  outputLines = adjustIndentation(outputLines);
  outputLines = removeFirstLineAfterComments(outputLines);
  outputLines = replaceRefDocsUrls(outputLines);

  const preambleLines = [
    `// This snippet file was generated by processing the source file:`,
    `// ${sourceFile}`,
    `//`,
    `// To update the snippets in this file, edit the source and then run`,
    `// 'npm run snippets'.`,
    ``,
  ];
  const content = [...preambleLines, ...outputLines].join("\n");
  return { content, renameMappings };
}

function listSnippetFiles(): string[] {
  const results: string[] = [];
  const root = ".";

  function walkDir(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          entry.name === "node_modules" ||
          entry.name === "snippets" ||
          entry.name === ".git"
        ) {
          continue;
        }
        walkDir(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".js")) {
        results.push(fullPath.replace(/\\/g, "/"));
      }
    }
  }

  walkDir(root);
  return results;
}

function extractProductFromPath(filePath: string): string {
  const normalized = filePath.replace(/^\.\//, "");
  const parts = normalized.split("/");
  if (parts.length >= 2) {
    let product = parts[0];
    if (product.endsWith("-next")) {
      product = product.slice(0, -5);
    }
    return product;
  }
  const fileName = parts[0].replace(".js", "");
  const productHints: Record<string, string> = {
    "placeholder": "app",
  };
  return productHints[fileName] || fileName;
}

function collectSnippets(filePath: string): SnippetsConfig {
  const fileContents = fs.readFileSync(filePath).toString();
  const lines = fileContents.split("\n");

  const config: SnippetsConfig = {
    enabled: false,
    suffix: DEFAULT_SUFFIX,
    map: {},
  };

  config.enabled = lines.some((l) => !!l.match(RE_SNIPPETS_SEPARATION));
  if (!config.enabled) {
    return config;
  }

  const suffixLine = lines.find((l) => !!l.match(RE_SNIPPETS_SUFFIX));
  if (suffixLine) {
    const m = suffixLine.match(RE_SNIPPETS_SUFFIX);

    if (m && m[1]) {
      config.suffix = m[1];
    }
  }

  let inSnippetNames: string[] = [];

  for (const line of lines) {
    const startMatch = line.match(RE_START_SNIPPET);
    const endMatch = line.match(RE_END_SNIPPET);

    if (startMatch) {
      const snippetName = startMatch[1];
      if (config.map[snippetName] !== undefined) {
        throw new Error(`Detected more than one snippet with the tag ${snippetName}!`);
      }

      config.map[snippetName] = [line];
      inSnippetNames.push(snippetName);
    } else if (endMatch) {
      const snippetName = endMatch[1];

      if (!inSnippetNames.includes(snippetName)) {
        throw new Error(
          `Unrecognized END tag ${snippetName} in ${filePath}.`
        );
      }

      config.map[snippetName].push(line);
      inSnippetNames.splice(inSnippetNames.indexOf(snippetName), 1);
    } else if (inSnippetNames.length > 0) {
      for (const snippetName of inSnippetNames) {
        config.map[snippetName].push(line);
      }
    }
  }

  if (inSnippetNames.length > 0) {
    for (const unmatchedName of inSnippetNames) {
      process.stderr.write(
        `ERROR: Unmatched START tag "${unmatchedName}" in file: ${filePath}\n`
      );
    }
    config.enabled = false;
  }

  return config;
}

async function main() {
  const fileNames = listSnippetFiles();

  const manifest: SnippetManifest = {
    snippets: [],
    experimental_snippets: [],
    rename_mappings: [],
  };

  const snippetFirstSeen: Record<string, { sourceFile: string; product: string; suffix: string }> = {};
  const snippetShareTo: Record<string, string[]> = {};

  let hasMismatchError = false;

  for (const filePath of fileNames) {
    const fileContents = fs.readFileSync(filePath).toString();
    const allLines = fileContents.split("\n");

    const startTags: { name: string; line: number }[] = [];
    const endTags: { name: string; line: number }[] = [];

    allLines.forEach((line, idx) => {
      const sm = line.match(RE_START_SNIPPET);
      if (sm) startTags.push({ name: sm[1], line: idx + 1 });
      const em = line.match(RE_END_SNIPPET);
      if (em) endTags.push({ name: em[1], line: idx + 1 });
    });

    const startCount: Record<string, number> = {};
    const endCount: Record<string, number> = {};
    for (const t of startTags) startCount[t.name] = (startCount[t.name] || 0) + 1;
    for (const t of endTags) endCount[t.name] = (endCount[t.name] || 0) + 1;

    const allTagNames = new Set([...Object.keys(startCount), ...Object.keys(endCount)]);
    for (const tagName of allTagNames) {
      const sc = startCount[tagName] || 0;
      const ec = endCount[tagName] || 0;
      if (sc !== ec) {
        process.stderr.write(
          `ERROR: Mismatched tag "${tagName}" in ${filePath} - START count: ${sc}, END count: ${ec}\n`
        );
        hasMismatchError = true;
      }
    }

    const config = collectSnippets(filePath);
    if (!config.enabled) {
      continue;
    }

    const fileSlug = filePath
      .replace(".js", "")
      .replace("./", "")
      .replace(/\./g, "-");
    const snippetDir = path.join("./snippets", fileSlug);
    const product = extractProductFromPath(filePath);

    console.log(
      `Processing: ${filePath} --> ${snippetDir} (suffix=${config.suffix})`
    );

    if (!fs.existsSync(snippetDir)) {
      fs.mkdirSync(snippetDir, { recursive: true });
    }

    for (const snippetName in config.map) {
      const snippetLines = config.map[snippetName];

      if (startCount[snippetName] !== (endCount[snippetName] || 0)) {
        continue;
      }

      const usesNamespace = hasNamespaceImports(snippetLines);
      const usesModular = hasModularImports(snippetLines);
      const mixed = usesNamespace && usesModular;

      const deps = scanDependencies(snippetLines);
      const experimental = isExperimental(deps);

      if (snippetFirstSeen[snippetName]) {
        if (!snippetShareTo[snippetName]) {
          snippetShareTo[snippetName] = [];
        }
        snippetShareTo[snippetName].push(product);
        continue;
      }

      snippetFirstSeen[snippetName] = { sourceFile: filePath, product, suffix: config.suffix };

      if (mixed) {
        const modularSuffix = "_modular";
        const namespaceSuffix = "_namespaces";

        const modularResult = processSnippetWithNamespaceReplacement(
          snippetLines,
          filePath,
          modularSuffix
        );
        const modularPath = path.join(snippetDir, `${snippetName}${modularSuffix}.js`);
        fs.writeFileSync(modularPath, modularResult.content);

        const namespaceContent = processSnippet(
          snippetLines,
          filePath,
          namespaceSuffix
        );
        const namespacePath = path.join(snippetDir, `${snippetName}${namespaceSuffix}.js`);
        fs.writeFileSync(namespacePath, namespaceContent);

        manifest.rename_mappings.push(...modularResult.renameMappings);

        const entry: SnippetIndexEntry = {
          id: snippetName,
          sourceFile: filePath,
          product,
          suffix: `${modularSuffix}+${namespaceSuffix}`,
          deps,
        };
        if (experimental) {
          entry.experimental = true;
          manifest.experimental_snippets.push(snippetName);
        }
        manifest.snippets.push(entry);
      } else {
        if (usesNamespace) {
          const result = processSnippetWithNamespaceReplacement(
            snippetLines,
            filePath,
            config.suffix
          );
          const newFilePath = path.join(snippetDir, `${snippetName}.js`);
          fs.writeFileSync(newFilePath, result.content);

          manifest.rename_mappings.push(...result.renameMappings);
        } else {
          const content = processSnippet(
            snippetLines,
            filePath,
            config.suffix
          );
          const newFilePath = path.join(snippetDir, `${snippetName}.js`);
          fs.writeFileSync(newFilePath, content);
        }

        const entry: SnippetIndexEntry = {
          id: snippetName,
          sourceFile: filePath,
          product,
          suffix: config.suffix,
          deps,
        };
        if (experimental) {
          entry.experimental = true;
          manifest.experimental_snippets.push(snippetName);
        }
        manifest.snippets.push(entry);
      }
    }
  }

  if (hasMismatchError) {
    process.exit(1);
  }

  for (const snippetName in snippetShareTo) {
    const entry = manifest.snippets.find((s) => s.id === snippetName);
    if (entry) {
      entry.share_to = [...new Set(snippetShareTo[snippetName])];
    }
  }

  const manifestPath = path.join("./snippets", "snippets_manifest.json");
  const renameMapPath = path.join("./snippets", "rename_mappings.json");

  if (!fs.existsSync("./snippets")) {
    fs.mkdirSync("./snippets", { recursive: true });
  }

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  fs.writeFileSync(renameMapPath, JSON.stringify(manifest.rename_mappings, null, 2));

  console.log(`\nManifest written to: ${manifestPath}`);
  console.log(`Rename mappings written to: ${renameMapPath}`);
  console.log(`Total snippets indexed: ${manifest.snippets.length}`);
  console.log(`Experimental snippets: ${manifest.experimental_snippets.length}`);
}

main();
