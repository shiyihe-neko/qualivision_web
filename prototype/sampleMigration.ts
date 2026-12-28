import { Study } from './model';

// Compatibility for built-in samples saved by the first prototype.
// Custom projects and user-authored text that differs from the built-in defaults stay untouched.
const englishDefaults: Record<string, string> = {
  "\u4ece\u521d\u6b21\u63a2\u7d22\u5230\u719f\u7ec3\u4f7f\u7528": "From first exploration to fluent use",
  "\u754c\u9762\u7b56\u7565\u4e0e\u4efb\u52a1\u8868\u73b0": "Interface strategies & task performance",
  "\u53c2\u4e0e\u8005 01": "Participant 01",
  "\u7b56\u7565 / Strategy": "Strategy",
  "\u53c2\u4e0e\u8005\u7ec4\u7ec7\u4e0e\u8c03\u6574\u884c\u52a8\u7684\u65b9\u5f0f\u3002": "How participants organize and adapt their actions.",
  "\u63a2\u7d22": "Exploration",
  "\u5c1d\u8bd5\u9009\u9879\u3001\u6bd4\u8f83\u4fe1\u606f\u6216\u5bfb\u627e\u8def\u5f84\u3002": "Trying options, comparing information, or finding a path.",
  "\u53cd\u601d\u4e0e\u68c0\u67e5": "Reflection & checking",
  "\u505c\u4e0b\u6765\u68c0\u67e5\u7ed3\u679c\uff0c\u89e3\u91ca\u6216\u8c03\u6574\u5148\u524d\u7684\u5224\u65ad\u3002": "Pausing to check a result, explain a decision, or revise an earlier judgment.",
  "\u8bf7\u6c42\u5e2e\u52a9": "Request help",
  "\u660e\u786e\u5411\u7814\u7a76\u8005\u63d0\u51fa\u95ee\u9898\u6216\u8bf7\u6c42\u534f\u52a9\uff1b\u6bcf\u6b21\u8bf7\u6c42\u8bb0\u4e00\u6b21\u3002": "An explicit question or request for assistance directed to the researcher. Record each request once.",
  "\u91cd\u65b0\u5c1d\u8bd5": "Retry",
  "\u660e\u786e\u64a4\u9500\u6216\u91cd\u65b0\u5f00\u59cb\u4e00\u6b21\u64cd\u4f5c\u3002": "An explicit undo or fresh attempt at an operation.",
  "\u6709\u7ecf\u9a8c": "Experienced",
  "\u53c2\u4e0e\u8005 02": "Participant 02",
  "\u65b0\u624b": "Novice",
  "\u53c2\u4e0e\u8005 03": "Participant 03",
  "\u9996\u6b21\u4f7f\u7528": "First use",
  "\u518d\u6b21\u4f7f\u7528": "Repeat use",
  "\u5c4f\u5e55\u5f55\u5236": "Screen recording",
  "\u573a\u666f\u673a\u4f4d": "Context camera",
  "\u8def\u7ebf\u89c4\u5212": "Route planning",
  "A \u00b7 \u57fa\u7840\u754c\u9762": "A \u00b7 Basic interface",
  "B \u00b7 \u8f85\u52a9\u754c\u9762": "B \u00b7 Assisted interface",
  "\u4fe1\u606f\u67e5\u627e": "Information search",
  "\u81ea\u7531\u4f7f\u7528\u4e0e\u56de\u987e": "Free use & reflection",
  "\u6d4f\u89c8\u5e76\u6bd4\u8f83\u5019\u9009\u9009\u9879\u3002\u5148\u4fdd\u7559\u4e0a\u4e0b\u6587\uff0c\u518d\u5224\u65ad\u5176\u7b56\u7565\u3002": "Browsing and comparing options. Keep the context before interpreting the strategy.",
  "\u56de\u770b\u9009\u62e9\u7ed3\u679c\uff1b\u8fd9\u662f\u5426\u6784\u6210\u53cd\u601d\uff0c\u9700\u8981\u7ed3\u5408\u8bed\u8a00\u4e0e\u64cd\u4f5c\u5224\u65ad\u3002": "Reviewing the result. Whether this is reflection needs to be checked against speech and actions.",
  "\u8be2\u95ee\u5f53\u524d\u9009\u62e9\u662f\u5426\u6ee1\u8db3\u4efb\u52a1\u8981\u6c42\u3002": "Asking whether the current choice meets the task requirements.",
  "\u7b2c\u4e8c\u6b21\u8bf7\u6c42\u7814\u7a76\u8005\u786e\u8ba4\u3002": "Asking the researcher for confirmation a second time.",
  "\u8fd4\u56de\u4e0a\u4e00\u6b65\u540e\u91cd\u65b0\u5c1d\u8bd5\u3002": "Returning to the previous step and trying again.",
  "\u4efb\u52a1\u4e0e\u6761\u4ef6\u7814\u7a76 \u00b7 3 \u4f4d\u53c2\u4e0e\u8005 \u00b7 \u4e0d\u7b49\u6b21\u6570\u89c2\u6d4b": "Tasks & conditions \u00b7 3 participants \u00b7 Unequal observation counts",
  "\u53c2\u4e0e\u8005\u4e0e\u4f1a\u8bdd\u7814\u7a76 \u00b7 \u4e24\u8f6e\u4f7f\u7528\u4e0e\u56de\u987e": "Participants & sessions \u00b7 Two rounds of use and reflection",
  "\u5efa\u7acb\u521d\u59cb\u7f16\u7801\u65b9\u6848\uff0c\u533a\u5206\u884c\u52a8\u7b56\u7565\u4e0e\u77ac\u65f6\u4e8b\u4ef6\u3002": "Established the initial codebook, distinguishing strategies from point events.",
  "\u53c2\u4e0e\u8005\u80cc\u666f": "Participant background",
  "\u4efb\u52a1\u8868\u73b0": "Task performance",
  "\u6211\u5148\u770b\u770b\u6709\u54ea\u4e9b\u9009\u9879\uff0c\u518d\u51b3\u5b9a\u4ece\u54ea\u91cc\u5f00\u59cb\u3002": "I will look at the available options before deciding where to start.",
  "\u8fd9\u4e2a\u9009\u9879\u662f\u7b26\u5408\u8981\u6c42\u7684\u5417\uff1f": "Does this option meet the requirements?",
  "\u521a\u624d\u597d\u50cf\u6f0f\u6389\u4e86\u4e00\u4e2a\u6761\u4ef6\uff0c\u6211\u56de\u53bb\u786e\u8ba4\u4e00\u4e0b\u3002": "I may have missed a condition. Let me go back and check.",
  "\u8fd9\u6b21\u6211\u77e5\u9053\u5148\u627e\u54ea\u91cc\u4e86\uff0c\u53ef\u4ee5\u6bd4\u8f83\u8fd9\u4e24\u4e2a\u7ed3\u679c\u3002": "This time I know where to look first. I can compare these two results.",
  "\u6211\u518d\u68c0\u67e5\u4e00\u904d\uff0c\u8fd9\u4e2a\u7ed3\u679c\u5e94\u8be5\u53ef\u4ee5\u3002": "Let me check once more. This result should work."
};
export function migrateSampleToEnglish(study: Study): Study {
  if (!['sample-tasks', 'sample-sessions'].includes(study.id)) return study;
  const translate = (value: unknown): unknown => {
    if (typeof value === 'string') return englishDefaults[value] ?? value;
    if (Array.isArray(value)) return value.map(translate);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, translate(child)]));
    return value;
  };
  return translate(study) as Study;
}
