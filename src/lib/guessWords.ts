/**
 * Wörter für „Erst raten“, von Hand ausgewählt: Die in der App gezeigten Bedeutungen der Teile
 * müssen wirklich zur Lösung führen (电脑 = Strom + Gehirn → Computer). Bei Wörtern ohne diesen
 * Zusammenhang (前面 = vorne + Nudeln) bringt Raten laut Grimaldi & Karpicke 2012 nichts.
 */
export const GUESS_WORDS = new Set(
  `
  好 名字 朋友 认识 高兴 多少 家 女儿 吃 茶 菜 喜欢 明天 上午 商店 钱
  住 医院 医生 学习 字 汉字 看 电影 电脑 出租车 冷 欢迎 休息 时间 鸡蛋 好吃
  旁边 生病 跑步 教室 告诉 手机 生日 快乐 邻居 眼镜 一样 电梯 冰箱 洗手间 洗澡 附近
  果汁 超市 满意 年级 校长 数学 体育 容易 办公室 检查 感冒 锻炼 小心 比赛 爬山 熊猫
  故事 变化 最近 图书馆 新闻 结婚 节日 同意 爱情 浪漫 羡慕 心情 感觉 流泪 轻松 性格
  耐心 冷静 招聘 申请 加班 能力 售货员 导游 竞争 小说 答案 填空 基础 判断 堵车 加油站
  牙膏 毛巾 食品 购物 密码 气候 温度 凉快 污染 减肥 笑话 开玩笑 观众 广播 限制 农村
  增加 超过 数字 意见 恐怕 不但 不仅 平时 改变 握手 理想 高级 永远 访问 工具 排列
  `
    .trim()
    .split(/\s+/),
);
