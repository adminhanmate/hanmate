"""Rà soát thủ công bộ dữ liệu v4 (23/12/2026): sửa lỗi từ, pinyin, bản dịch; bỏ mẫu lạc đề.

Mọi thay đổi được liệt kê cụ thể kèm lý do để báo cáo đồ án có thể truy lại:

* ``REMOVE``: mẫu Tatoeba bị bộ lọc từ khóa chọn nhầm, không thuộc tình huống du lịch.
* ``TATOEBA``: mẫu Tatoeba giữ lại. Pinyin viết lại bằng tay (pypinyin sai chữ đa
  âm như 便宜/空调/待/地/得, làm rơi chữ số và dấu câu). Bản dịch tiếng Việt được
  sửa khi bản gốc sai nghĩa hoặc lỗi chính tả. Chữ phồn thể đổi sang giản thể.
  Giấy phép CC BY 2.0 FR cho phép chỉnh sửa; trường ``review_note`` ghi rõ đã sửa.
* ``TEAM``: mẫu tự soạn có câu hỏi không khớp câu trả lời hoặc câu chưa tự nhiên.

Chạy (từ thư mục ai/project), không chạy lại hai lần sẽ cũng không sao:
    .\\.venv\\Scripts\\python.exe scripts\\review_dataset_v4.py
"""

import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.dataset.pipeline import load_jsonl, write_jsonl  # noqa: E402
from app.dataset.admin import rebuild_version  # noqa: E402

REVIEW_NOTE = "Rà soát 23/12/2026: sửa pinyin/bản dịch so với bản gốc"
PROMPT = "Nói câu này bằng tiếng Trung: {vi}"

REMOVE = {
    "tatoeba-10484053": "Hỏi cái lược ở đâu, không phải hỏi đường",
    "tatoeba-1235585": "Đồ vật của ai, không thuộc du lịch",
    "tatoeba-136401": "Hỏi nơi ở cá nhân, không phải hỏi đường",
    "tatoeba-393584": "Hỏi nơi ở cá nhân, không phải hỏi đường",
    "tatoeba-7768199": "Hỏi nơi ở cá nhân, không phải hỏi đường",
    "tatoeba-1851461": "Hỏi con mèo ở đâu",
    "tatoeba-2485281": "Gấp máy bay giấy, không phải sân bay",
    "tatoeba-2680361": "Chứng khoán, bị gắn nhầm chủ đề phương tiện",
    "tatoeba-3537851": "Máy bay mất tích trong rừng, không phải tình huống của khách",
    "tatoeba-364848": "Lạc trong rừng, không phải hỏi đường khi du lịch",
    "tatoeba-552096": "Lạc trong rừng, không phải hỏi đường khi du lịch",
    "tatoeba-3709330": "Vé xem phim, bị gắn nhầm chủ đề phương tiện",
    "tatoeba-473010": "Công nghiệp ô tô Detroit",
    "tatoeba-501426": "Câu đùa về ảnh hộ chiếu",
    "tatoeba-502859": "Nhìn trần nhà, không thuộc khách sạn",
    "tatoeba-6728905": "Sưu tập tem (邮票 bị bộ lọc hiểu là vé), có chữ phồn thể",
    "tatoeba-6828242": "Câu thô tục",
    "tatoeba-8679680": "Hỏi quen Tom ở đâu, xưng hô thô",
    "tatoeba-760892": "Có lỗi chữ 找打了 và không thuộc tình huống du lịch",
    "tatoeba-4563003": "贵姓 là hỏi họ, bị dịch sai và gắn nhầm chủ đề mua sắm",
    "tatoeba-424500": "Vận tốc tàu tính bằng dặm, không hữu ích cho người học",
}

# id -> (chữ Hán, pinyin, tiếng Việt[, chủ đề mới])
TATOEBA = {
    "tatoeba-10005869": ("在第一个信号灯处右转。", "Zài dì yī ge xìnhàodēng chù yòuzhuǎn.", "Đến đèn giao thông đầu tiên thì rẽ phải."),
    "tatoeba-1335441": ("为了准时到达那里，我们叫了出租车。", "Wèile zhǔnshí dàodá nàli, wǒmen jiàole chūzūchē.", "Để đến đó đúng giờ, chúng tôi đã gọi taxi."),
    "tatoeba-13504539": ("超市真大！", "Chāoshì zhēn dà!", "Siêu thị to thật!"),
    "tatoeba-1361983": ("自助餐厅在哪里？", "Zìzhù cāntīng zài nǎlǐ?", "Nhà hàng buffet ở đâu?"),
    "tatoeba-13853016": ("我妈妈去购物了。", "Wǒ māma qù gòuwù le.", "Mẹ tôi đi mua sắm rồi."),
    "tatoeba-13953750": ("浙江在哪里？", "Zhèjiāng zài nǎlǐ?", "Chiết Giang ở đâu?"),
    "tatoeba-1779299": ("赶快点，否则要错过公共汽车了。", "Gǎnkuài diǎn, fǒuzé yào cuòguò gōnggòng qìchē le.", "Nhanh lên, không thì lỡ xe buýt bây giờ."),
    "tatoeba-1944852": ("帮我找间空房间。", "Bāng wǒ zhǎo jiān kōng fángjiān.", "Giúp tôi tìm một phòng trống."),
    "tatoeba-2516542": ("这是一家专门为学生提供服务的商店。", "Zhè shì yì jiā zhuānmén wèi xuésheng tígōng fúwù de shāngdiàn.", "Đây là cửa hàng chuyên phục vụ học sinh, sinh viên."),
    "tatoeba-2518641": ("巴士虽然停了，但是没有人下车。", "Bāshì suīrán tíng le, dànshì méiyǒu rén xià chē.", "Xe buýt đã dừng nhưng không có ai xuống xe."),
    "tatoeba-332881": ("我的房间号是多少？", "Wǒ de fángjiān hào shì duōshao?", "Số phòng của tôi là bao nhiêu?"),
    "tatoeba-334085": ("我在下一站下车。", "Wǒ zài xià yí zhàn xià chē.", "Tôi xuống ở trạm tiếp theo."),
    "tatoeba-334181": ("去火车站要多久？", "Qù huǒchēzhàn yào duō jiǔ?", "Đi đến ga tàu mất bao lâu?"),
    "tatoeba-334850": ("很幸运地，我在机场遇到了我的老朋友。", "Hěn xìngyùn de, wǒ zài jīchǎng yùdàole wǒ de lǎo péngyou.", "Thật may mắn, tôi gặp lại bạn cũ ở sân bay."),
    "tatoeba-335240": ("我正好赶上了最后一班火车。", "Wǒ zhènghǎo gǎnshàngle zuìhòu yì bān huǒchē.", "Tôi vừa kịp bắt chuyến tàu cuối cùng."),
    "tatoeba-342845": ("下午六点半到帝国酒店的大堂找我。", "Xiàwǔ liù diǎn bàn dào Dìguó Jiǔdiàn de dàtáng zhǎo wǒ.", "Sáu giờ rưỡi chiều hãy đến sảnh khách sạn Đế Quốc tìm tôi."),
    "tatoeba-343443": ("请开到希尔顿酒店。", "Qǐng kāi dào Xī'ěrdùn Jiǔdiàn.", "Làm ơn chở tôi đến khách sạn Hilton.", "transport"),
    "tatoeba-344190": ("到机场有多远？", "Dào jīchǎng yǒu duō yuǎn?", "Đến sân bay bao xa?"),
    "tatoeba-344191": ("乘机场大巴去机场要多久？", "Chéng jīchǎng dàbā qù jīchǎng yào duō jiǔ?", "Đi xe buýt sân bay đến sân bay mất bao lâu?"),
    "tatoeba-346667": ("洗手间在哪里？", "Xǐshǒujiān zài nǎlǐ?", "Nhà vệ sinh ở đâu vậy?"),
    "tatoeba-346873": ("不好意思，我迷路了。", "Bù hǎoyìsi, wǒ mílù le.", "Ngại quá, tôi bị lạc đường rồi."),
    "tatoeba-3537618": ("你往前走，然后往右转，过了红绿灯就到了。", "Nǐ wǎng qián zǒu, ránhòu wǎng yòu zhuǎn, guòle hónglǜdēng jiù dào le.", "Bạn đi thẳng, rồi rẽ phải, qua đèn giao thông là đến."),
    "tatoeba-3537636": ("你的房间真干净。", "Nǐ de fángjiān zhēn gānjìng.", "Phòng của bạn sạch thật."),
    "tatoeba-3537667": ("飞往北京的飞机就要起飞了。", "Fēi wǎng Běijīng de fēijī jiù yào qǐfēi le.", "Máy bay đi Bắc Kinh sắp cất cánh rồi."),
    "tatoeba-3537951": ("飞机降落在新山一机场。", "Fēijī jiàngluò zài Xīnshānyī Jīchǎng.", "Máy bay hạ cánh xuống sân bay Tân Sơn Nhất."),
    "tatoeba-3538027": ("这种布既便宜又结实。", "Zhè zhǒng bù jì piányi yòu jiēshi.", "Loại vải này vừa rẻ vừa bền."),
    "tatoeba-375320": ("我下一站下车。", "Wǒ xià yí zhàn xià chē.", "Trạm sau tôi xuống."),
    "tatoeba-382416": ("对不起，我迷路了。", "Duìbuqǐ, wǒ mílù le.", "Xin lỗi, tôi bị lạc đường rồi."),
    "tatoeba-389446": ("不要忘了票。", "Búyào wàngle piào.", "Đừng quên vé nhé."),
    "tatoeba-9423595": ("别把票忘了。", "Bié bǎ piào wàng le.", "Đừng để quên vé đấy."),
    "tatoeba-394981": ("附近有没有青年旅舍？", "Fùjìn yǒu méiyǒu qīngnián lǚshè?", "Gần đây có nhà nghỉ thanh niên (hostel) nào không?"),
    "tatoeba-395891": ("我们匆忙地去火车站了。", "Wǒmen cōngmáng de qù huǒchēzhàn le.", "Chúng tôi vội vã đi đến ga tàu."),
    "tatoeba-400600": ("要是你有空的话，我们就去购物吧。", "Yàoshi nǐ yǒu kòng dehuà, wǒmen jiù qù gòuwù ba.", "Nếu bạn rảnh thì chúng ta đi mua sắm nhé."),
    "tatoeba-403710": ("我能在哪里乘上机场巴士？", "Wǒ néng zài nǎlǐ chéngshang jīchǎng bāshì?", "Tôi có thể bắt xe buýt sân bay ở đâu?"),
    "tatoeba-420262": ("一点也不便宜，贵得不得了。", "Yìdiǎn yě bù piányi, guì de bùdéliǎo.", "Chẳng rẻ chút nào, đắt kinh khủng."),
    "tatoeba-462033": ("能否请您给我看一下您的护照？", "Néngfǒu qǐng nín gěi wǒ kàn yíxià nín de hùzhào?", "Xin ông vui lòng cho tôi xem hộ chiếu."),
    "tatoeba-4761402": ("可是太贵了！", "Kěshì tài guì le!", "Nhưng mà đắt quá!"),
    "tatoeba-481172": ("你的手表比我的贵。", "Nǐ de shǒubiǎo bǐ wǒ de guì.", "Đồng hồ của bạn đắt hơn của tôi."),
    "tatoeba-501524": ("我该去买东西了，我一小时后回来。", "Wǒ gāi qù mǎi dōngxi le, wǒ yì xiǎoshí hòu huílai.", "Tôi phải đi mua đồ rồi, một tiếng nữa tôi quay lại."),
    "tatoeba-501553": ("浴室在哪里？", "Yùshì zài nǎlǐ?", "Phòng tắm ở đâu?", "hotel"),
    "tatoeba-503110": ("我在火车上待了12小时。", "Wǒ zài huǒchē shang dāile shí'èr xiǎoshí.", "Tôi đã ở trên tàu 12 tiếng."),
    "tatoeba-5092330": ("向右转。", "Xiàng yòu zhuǎn.", "Rẽ phải."),
    "tatoeba-5958725": ("他是一家海滨餐厅的服务员。", "Tā shì yì jiā hǎibīn cāntīng de fúwùyuán.", "Anh ấy là nhân viên phục vụ ở một nhà hàng ven biển."),
    "tatoeba-736531": ("我想要个有空调的房间。", "Wǒ xiǎng yào ge yǒu kōngtiáo de fángjiān.", "Tôi muốn một phòng có điều hòa."),
    "tatoeba-746043": ("机场大巴从哪里出发？", "Jīchǎng dàbā cóng nǎlǐ chūfā?", "Xe buýt sân bay xuất phát từ đâu?"),
    "tatoeba-746056": ("下一个街角左转。", "Xià yí ge jiējiǎo zuǒ zhuǎn.", "Đến góc phố tiếp theo thì rẽ trái."),
    "tatoeba-746061": ("请出示您的票子。", "Qǐng chūshì nín de piàozi.", "Xin vui lòng xuất trình vé."),
    "tatoeba-7771881": ("汤姆从出租车上下来了。", "Tāngmǔ cóng chūzūchē shang xiàlai le.", "Tom bước xuống taxi."),
    "tatoeba-794185": ("请帮我叫宾馆保安。", "Qǐng bāng wǒ jiào bīnguǎn bǎo'ān.", "Làm ơn gọi giúp tôi bảo vệ khách sạn."),
    "tatoeba-794187": ("我的行李丢了。", "Wǒ de xíngli diū le.", "Hành lý của tôi bị mất rồi."),
    "tatoeba-794250": ("你会迷路的。", "Nǐ huì mílù de.", "Bạn sẽ bị lạc đấy."),
    "tatoeba-825798": ("今天鱼很便宜。", "Jīntiān yú hěn piányi.", "Hôm nay cá rẻ lắm."),
    "tatoeba-826541": ("在美国，当你进入餐厅时，你可选择坐在吸烟区或是禁烟区。", "Zài Měiguó, dāng nǐ jìnrù cāntīng shí, nǐ kě xuǎnzé zuò zài xīyānqū huòshì jìnyānqū.", "Ở Mỹ, khi vào nhà hàng, bạn có thể chọn ngồi ở khu vực hút thuốc hoặc khu vực cấm hút thuốc."),
    "tatoeba-8686702": ("请问这个手帕多少钱？", "Qǐngwèn zhège shǒupà duōshao qián?", "Xin hỏi chiếc khăn tay này bao nhiêu tiền?"),
    "tatoeba-8703965": ("我的房间里没有时钟。", "Wǒ de fángjiān li méiyǒu shízhōng.", "Trong phòng tôi không có đồng hồ."),
    "tatoeba-8935386": ("我经常用信用卡，而不是钞票。", "Wǒ jīngcháng yòng xìnyòngkǎ, ér bú shì chāopiào.", "Tôi thường dùng thẻ tín dụng chứ không dùng tiền mặt.", "shopping"),
    "tatoeba-8976063": ("这本书虽然很厚，但是不贵。", "Zhè běn shū suīrán hěn hòu, dànshì bú guì.", "Quyển sách này tuy dày nhưng không đắt."),
}

# Mẫu tự soạn: chỉ các trường cần sửa.
TEAM = {
    # Câu hỏi về "thông báo hoãn chuyến" nhưng câu trả lời là "máy bay trễ rồi à?".
    "travel-0010": {"user_text": "Hỏi máy bay có bị trễ không thì nói thế nào?", "assistant_vi": "Máy bay bị trễ rồi à?"},
    # 服务员 dùng để gọi người phục vụ; 毛巾 là khăn nói chung (khăn tắm là 浴巾).
    "travel-0016": {"assistant_vi": "Phục vụ ơi, cho tôi xin một chiếc khăn."},
    # 前台在哪里办理入住 nghĩa là "quầy lễ tân làm thủ tục ở đâu", không tự nhiên.
    "travel-0017": {"user_text": "Hỏi làm thủ tục nhận phòng ở đâu?", "assistant_zh": "请问，在哪里办理入住？", "assistant_pinyin": "Qǐngwèn, zài nǎlǐ bànlǐ rùzhù?", "assistant_vi": "Xin hỏi, làm thủ tục nhận phòng ở đâu?"},
    "travel-0022": {"assistant_vi": "Cho tôi xem thực đơn."},
    # "Không ăn cay được" là 不能吃辣; 不吃辣 là "không ăn cay".
    "travel-0024": {"assistant_zh": "我不能吃辣。", "assistant_pinyin": "Wǒ bù néng chī là.", "assistant_vi": "Tôi không ăn cay được."},
    # Câu hỏi "lớn hơn" nhưng 有大号的吗 là "có cỡ lớn không".
    "travel-0034": {"user_text": "Có cỡ lớn không?"},
    # "chiếc quần áo" sai từ; 这件衣服 = cái áo/bộ đồ này.
    "travel-0036": {"assistant_vi": "Tôi muốn thử chiếc áo này."},
    "travel-0037": {"user_text": "Có thể thanh toán bằng thẻ không?"},
    "travel-0040": {"user_text": "Tạo câu hỏi xem cửa hàng có cỡ nhỏ không."},
    "travel-0045": {"user_text": "Đi đến thư viện thế nào?", "assistant_vi": "Xin hỏi, đi đến thư viện thế nào?"},
    # 哪一站下车 thiếu chủ ngữ và động từ tình thái, nghe cụt.
    "travel-0055": {"assistant_zh": "请问，我应该在哪一站下车？", "assistant_pinyin": "Qǐngwèn, wǒ yīnggāi zài nǎ yí zhàn xià chē?", "assistant_vi": "Xin hỏi, tôi nên xuống ở trạm nào?"},
    "travel-0007": {"user_text": "Muốn nhờ người khác đưa hộ chiếu bằng cấu trúc 把 thì nói thế nào?"},
}


def review(records: list[dict]) -> tuple[list[dict], dict]:
    stats = {"removed": 0, "tatoeba_fixed": 0, "team_fixed": 0}
    reviewed = []
    for record in records:
        record_id = record["id"]
        if record_id in REMOVE:
            stats["removed"] += 1
            continue
        item = dict(record)
        if record_id in TATOEBA:
            zh, pinyin, vi, *topic = TATOEBA[record_id]
            item.update(
                assistant_zh=zh,
                assistant_pinyin=pinyin,
                assistant_vi=vi,
                user_text=PROMPT.format(vi=vi),
                review_note=REVIEW_NOTE,
            )
            item.pop("pinyin_auto", None)
            if topic:
                item["topic"] = topic[0]
            stats["tatoeba_fixed"] += 1
        elif record_id in TEAM:
            item.update(TEAM[record_id])
            stats["team_fixed"] += 1
        reviewed.append(item)
    return reviewed, stats


def main() -> None:
    path = PROJECT_ROOT / "data" / "datasets" / "travel_zh_v4.jsonl"
    records = load_jsonl(path)
    known = {record["id"] for record in records}
    missing = sorted((set(REMOVE) | set(TATOEBA) | set(TEAM)) - known)
    reviewed, stats = review(records)
    write_jsonl(path, reviewed)
    manifest = rebuild_version(PROJECT_ROOT / "data" / "datasets", "v4")

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(json.dumps({
        **stats,
        "not_found_ids (đã xử lý ở lần chạy trước)": missing,
        "total_records": manifest["total_records"],
        "quota": f"{manifest['quota']['present']}/{manifest['quota']['required']}",
        "pinyin_warnings": manifest["pinyin_warnings"],
        "quality_warnings": manifest.get("quality_warnings", []),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
